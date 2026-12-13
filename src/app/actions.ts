"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { runAppraisal } from "@/lib/appraise";
import { setSetting } from "@/lib/db";
import {
  createItem,
  deleteImage,
  deleteItem,
  getImages,
  getItem,
  readImage,
  updateItem,
  type ItemStatus,
} from "@/lib/items";
import {
  createListing,
  disconnect,
  finishLogin,
  getRequestResult,
  startLogin,
  TraderaError,
} from "@/lib/tradera";

export type ActionState = { error?: string; message?: string } | null;

function invalidate() {
  revalidatePath("/", "layout");
}

const int = (v: FormDataEntryValue | null): number | null => {
  const s = String(v ?? "").replace(/\s/g, "");
  if (s === "") return null;
  const n = Math.round(Number(s));
  return Number.isFinite(n) ? n : null;
};
const str = (v: FormDataEntryValue | null) => String(v ?? "").trim();

export async function reappraise(id: number, formData?: FormData) {
  const notes = formData?.get("notes");
  if (typeof notes === "string") updateItem(id, { notes });
  updateItem(id, { status: "appraising", error: null });
  after(() => runAppraisal(id));
  invalidate();
}

export async function saveDetails(id: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  updateItem(id, {
    name: str(formData.get("name")) || null,
    title: str(formData.get("title")).slice(0, 80) || null,
    description: str(formData.get("description")) || null,
    category: str(formData.get("category")) || null,
    price_low: int(formData.get("price_low")),
    price_high: int(formData.get("price_high")),
    start_price: int(formData.get("start_price")),
    buy_now_price: int(formData.get("buy_now_price")),
    notes: str(formData.get("notes")),
  });
  invalidate();
  return { message: "Saved" };
}

export async function setStatus(id: number, status: ItemStatus) {
  const item = getItem(id);
  if (!item) return;
  const fields: Parameters<typeof updateItem>[1] = { status };
  // Going back to "appraised" from a listing clears the Tradera link.
  if (status === "appraised" && (item.status === "listed" || item.status === "sold")) {
    Object.assign(fields, {
      tradera_item_id: null,
      tradera_url: null,
      tradera_request_id: null,
      tradera_demo: 0,
      listed_at: null,
      sold_price: null,
    });
  }
  updateItem(id, fields);
  invalidate();
}

export async function markSold(id: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  updateItem(id, { status: "sold", sold_price: int(formData.get("sold_price")) });
  invalidate();
  return { message: "Marked as sold" };
}

export async function linkTraderaManually(id: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const url = str(formData.get("url"));
  if (!/^https?:\/\/(www\.)?tradera\.com\//i.test(url)) return { error: "Paste a tradera.com item link." };
  const itemId = Number(url.match(/\/(\d{6,})(?:[/?-]|$)/)?.[1]) || null;
  updateItem(id, {
    status: "listed",
    tradera_url: url,
    tradera_item_id: itemId,
    tradera_demo: 0,
    listed_at: new Date().toISOString(),
  });
  invalidate();
  return { message: "Linked" };
}

export async function createTraderaListing(id: number, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const item = getItem(id);
  if (!item) return { error: "Item not found" };
  const title = str(formData.get("title"));
  const description = str(formData.get("description"));
  const categoryId = int(formData.get("category_id"));
  const itemType = formData.get("item_type") === "buy_now" ? "buy_now" : "auction";
  const startPrice = int(formData.get("start_price")) ?? 0;
  const buyNowPrice = int(formData.get("buy_now_price")) ?? 0;
  const pickupOnly = formData.get("pickup_only") === "on";

  if (!title) return { error: "Title is required." };
  if (title.length > 80) return { error: "Title can be at most 80 characters." };
  if (!description) return { error: "Description is required." };
  if (itemType === "auction" && startPrice < 1) return { error: "Set a start price." };
  if (itemType === "buy_now" && buyNowPrice < 1) return { error: "Set a buy-now price." };

  try {
    const result = await createListing({
      title,
      description,
      categoryId: categoryId ?? 0,
      durationDays: int(formData.get("duration")) ?? 7,
      itemType,
      startPrice,
      reservePrice: int(formData.get("reserve_price")) ?? 0,
      buyNowPrice,
      shippingCost: pickupOnly ? null : (int(formData.get("shipping_cost")) ?? 0),
      shippingCondition: str(formData.get("shipping_condition")),
      images: getImages(id).map((img) => ({ data: readImage(img.filename), mime: img.mime })),
      ownReference: `item-${id}`,
    });
    updateItem(id, {
      status: "listed",
      title,
      description,
      start_price: itemType === "auction" ? startPrice : null,
      buy_now_price: buyNowPrice || null,
      tradera_item_id: result.itemId,
      tradera_url: result.url,
      tradera_request_id: result.requestId,
      tradera_demo: result.demo ? 1 : 0,
      listed_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Tradera listing failed", e);
    return { error: e instanceof TraderaError ? e.message : `Listing failed: ${e instanceof Error ? e.message : e}` };
  }
  invalidate();
  return { message: "Listed on Tradera" };
}

export async function checkTraderaRequest(id: number): Promise<ActionState> {
  const item = getItem(id);
  if (!item?.tradera_request_id) return { error: "No pending Tradera request." };
  try {
    const r = await getRequestResult(item.tradera_request_id);
    if (!r) return { message: "Tradera is still processing the listing." };
    return { message: `Tradera says: ${r.code}${r.message ? ` (${r.message})` : ""}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Copy the photos into a new item that is about one piece of a lot, and appraise it. */
export async function splitOff(id: number, pieceName: string) {
  const item = getItem(id);
  if (!item) return;
  const images = getImages(id).map((img) => ({ data: readImage(img.filename), mime: img.mime }));
  const newId = createItem(
    `Only appraise this piece from the photos: ${pieceName}. Ignore the other objects.` +
      (item.notes ? `\nNotes on the original photos: ${item.notes}` : ""),
    images,
  );
  after(() => runAppraisal(newId));
  invalidate();
  redirect(`/items/${newId}`);
}

export async function removeItem(id: number) {
  deleteItem(id);
  invalidate();
  redirect("/");
}

export async function removeImage(imageId: number) {
  deleteImage(imageId);
  invalidate();
}

/** Use one of the item photos as the overview header image (null = automatic mosaic). */
export async function setBackground(filename: string | null) {
  setSetting("background_image", filename ? filename : null);
  invalidate();
}

// ---- Tradera account ----

export async function traderaLogin() {
  let url: string;
  try {
    url = startLogin();
  } catch (e) {
    redirect("/settings?error=" + encodeURIComponent(e instanceof Error ? e.message : String(e)));
  }
  redirect(url);
}

export async function traderaSaveToken(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const userId = int(formData.get("user_id"));
  const token = str(formData.get("token"));
  if (!userId) return { error: "Enter your Tradera user id." };
  try {
    await finishLogin(userId, token || null);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  invalidate();
  return { message: "Tradera account connected" };
}

export async function traderaDisconnect() {
  disconnect();
  invalidate();
}
