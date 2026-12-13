import "server-only";
import crypto from "node:crypto";
import { getSetting, setSetting } from "./db";

/**
 * Minimal Tradera SOAP v3 client (RestrictedService.AddItem / AddItemImage / AddItemCommit,
 * PublicService.FetchToken / GetCategories). Built from the published WSDL.
 *
 * Without TRADERA_APP_ID + TRADERA_APP_KEY + a connected user, the app runs in DEMO mode:
 * listings are simulated locally so you can try the whole flow.
 */

const NS = "http://api.tradera.com";
const RESTRICTED_URL = "https://api.tradera.com/v3/RestrictedService.asmx";
const PUBLIC_URL = "https://api.tradera.com/v3/PublicService.asmx";

interface Config {
  appId: number;
  appKey: string;
  publicKey: string | null;
  sandbox: boolean;
  userId: number | null;
  token: string | null;
}

function config(): Config | null {
  const appId = Number(process.env.TRADERA_APP_ID);
  const appKey = process.env.TRADERA_APP_KEY;
  if (!appId || !appKey) return null;
  const userId = Number(process.env.TRADERA_USER_ID || getSetting("tradera_user_id") || 0) || null;
  const token = process.env.TRADERA_TOKEN || getSetting("tradera_token");
  return {
    appId,
    appKey,
    publicKey: process.env.TRADERA_PUBLIC_KEY ?? null,
    sandbox: process.env.TRADERA_SANDBOX === "1" || process.env.TRADERA_SANDBOX === "true",
    userId,
    token,
  };
}

export type TraderaMode = "demo" | "needs-login" | "live";

export function traderaStatus(): {
  mode: TraderaMode;
  sandbox: boolean;
  userId: number | null;
  canLogin: boolean;
  tokenExpires: string | null;
} {
  const c = config();
  if (!c) return { mode: "demo", sandbox: false, userId: null, canLogin: false, tokenExpires: null };
  return {
    mode: c.userId && c.token ? "live" : "needs-login",
    sandbox: c.sandbox,
    userId: c.userId,
    canLogin: !!c.publicKey,
    tokenExpires: getSetting("tradera_token_expires"),
  };
}

// ---------- SOAP plumbing ----------

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const nil = (name: string) => `<${name} xsi:nil="true" />`;
const el = (name: string, v: string | number | boolean) => `<${name}>${esc(String(v))}</${name}>`;

function envelope(c: Config, body: string, withAuth: boolean): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Header>
    <AuthenticationHeader xmlns="${NS}">${el("AppId", c.appId)}${el("AppKey", c.appKey)}</AuthenticationHeader>
    ${withAuth ? `<AuthorizationHeader xmlns="${NS}">${el("UserId", c.userId ?? 0)}${el("Token", c.token ?? "")}</AuthorizationHeader>` : ""}
    <ConfigurationHeader xmlns="${NS}">${el("Sandbox", c.sandbox ? 1 : 0)}${el("MaxResultAge", 0)}</ConfigurationHeader>
  </soap:Header>
  <soap:Body>${body}</soap:Body>
</soap:Envelope>`;
}

export class TraderaError extends Error {}

async function soap(url: string, action: string, xml: string): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: `"${NS}/${action}"`,
    },
    body: xml,
  });
  const text = await res.text();
  const fault = pick(text, "faultstring");
  if (fault) throw new TraderaError(`Tradera ${action} misslyckades: ${fault}`);
  if (!res.ok) throw new TraderaError(`Tradera ${action} misslyckades: HTTP ${res.status} ${text.slice(0, 300)}`);
  return text;
}

function pick(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`));
  return m ? decode(m[1]) : null;
}

function decode(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// ---------- Account connection (token login) ----------

/** Start the Tradera token login: returns the URL the user should open. */
export function startLogin(): string {
  const c = config();
  if (!c?.publicKey) throw new TraderaError("Sätt TRADERA_PUBLIC_KEY för att kunna logga in.");
  const secret = crypto.randomUUID().replace(/-/g, "");
  setSetting("tradera_login_secret", secret);
  const params = new URLSearchParams({ appId: String(c.appId), pkey: c.publicKey, skey: secret });
  return `https://api.tradera.com/tokenlogin.aspx?${params}`;
}

/** Finish the login: store the token, fetching it with the secret key if it isn't given. */
export async function finishLogin(userId: number, token?: string | null, expires?: string | null) {
  const c = config();
  if (!c) throw new TraderaError("Tradera-appen är inte konfigurerad.");
  if (!token) {
    const secret = getSetting("tradera_login_secret");
    if (!secret) throw new TraderaError("Ingen inloggning pågår. Starta inloggningen igen.");
    const xml = await soap(
      PUBLIC_URL,
      "FetchToken",
      envelope(c, `<FetchToken xmlns="${NS}">${el("userId", userId)}${el("secretKey", secret)}</FetchToken>`, false),
    );
    token = pick(xml, "AuthToken");
    expires = pick(xml, "HardExpirationTime");
    if (!token) throw new TraderaError("Tradera skickade ingen token. Godkände du appen?");
  }
  setSetting("tradera_user_id", String(userId));
  setSetting("tradera_token", token);
  setSetting("tradera_token_expires", expires ?? null);
  setSetting("tradera_login_secret", null);
}

export function disconnect() {
  setSetting("tradera_user_id", null);
  setSetting("tradera_token", null);
  setSetting("tradera_token_expires", null);
}

// ---------- Categories ----------

export interface Category {
  id: number;
  path: string;
}

let categoryCache: Category[] | null = null;

export async function getCategories(): Promise<Category[]> {
  if (categoryCache) return categoryCache;
  const stored = getSetting("tradera_categories");
  if (stored) return (categoryCache = JSON.parse(stored));
  const c = config();
  if (!c) return [];
  const xml = await soap(PUBLIC_URL, "GetCategories", envelope(c, `<GetCategories xmlns="${NS}" />`, false));
  // Categories come back as nested <Category Id=".." Name=".."> elements.
  const out: Category[] = [];
  const stack: string[] = [];
  const re = /<(\/?)(?:\w+:)?Category\b([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const [, closing, attrs, selfClosing] = m;
    if (closing) {
      stack.pop();
      continue;
    }
    const id = Number(attrs.match(/Id="(\d+)"/)?.[1]);
    const name = decode(attrs.match(/Name="([^"]*)"/)?.[1] ?? "");
    if (!id) continue;
    const path = [...stack, name].join(" > ");
    out.push({ id, path });
    if (!selfClosing) stack.push(name);
  }
  categoryCache = out;
  setSetting("tradera_categories", JSON.stringify(out));
  return out;
}

// ---------- Listing ----------

export interface ListingInput {
  title: string;
  description: string;
  categoryId: number;
  durationDays: number;
  itemType: "auction" | "buy_now";
  startPrice: number;
  reservePrice: number;
  buyNowPrice: number;
  shippingCost: number | null; // null = pickup only
  shippingCondition: string;
  images: { data: Buffer; mime: string }[];
  ownReference: string;
}

export interface ListingResult {
  itemId: number;
  requestId: number | null;
  url: string;
  demo: boolean;
}

const IMAGE_FORMAT: Record<string, string> = { "image/jpeg": "Jpeg", "image/png": "Png", "image/gif": "Gif" };

export async function createListing(input: ListingInput): Promise<ListingResult> {
  const c = config();
  if (!c) {
    // DEMO mode: pretend it worked.
    await new Promise((r) => setTimeout(r, 800));
    const itemId = 900000000 + Math.floor(Math.random() * 99999999);
    return { itemId, requestId: null, url: `https://www.tradera.com/item/${itemId}`, demo: true };
  }
  if (!c.userId || !c.token) throw new TraderaError("Koppla först ditt Tradera-konto (Inställningar).");

  const paymentIds = (process.env.TRADERA_PAYMENT_OPTION_IDS ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter(Boolean);

  const shipping =
    input.shippingCost === null
      ? ""
      : `<ShippingOptions><ItemShipping>${nil("ShippingOptionId")}${el("Cost", input.shippingCost)}${nil("ShippingProviderId")}</ItemShipping></ShippingOptions>`;

  // Element order must follow the WSDL sequence for ItemRequest.
  const itemRequest = [
    el("Title", input.title),
    `<OwnReferences><string>${esc(input.ownReference)}</string></OwnReferences>`,
    el("CategoryId", input.categoryId),
    el("Duration", input.durationDays),
    el("Restarts", 0),
    el("StartPrice", input.itemType === "buy_now" ? 0 : input.startPrice),
    el("ReservePrice", input.itemType === "buy_now" ? 0 : input.reservePrice),
    el("BuyItNowPrice", input.buyNowPrice),
    el("Description", input.description),
    paymentIds.length ? `<PaymentOptionIds>${paymentIds.map((id) => el("int", id)).join("")}</PaymentOptionIds>` : "",
    shipping,
    el("AcceptedBidderId", 1),
    nil("CustomEndDate"),
    el("ItemType", input.itemType === "buy_now" ? 3 : 1),
    el("AutoCommit", false),
    nil("VAT"),
    input.shippingCondition ? el("ShippingCondition", input.shippingCondition) : "",
    el("DescriptionLanguageCodeIso2", "sv"),
    nil("RestartedFromItemId"),
  ].join("");

  const addXml = await soap(
    RESTRICTED_URL,
    "AddItem",
    envelope(c, `<AddItem xmlns="${NS}"><itemRequest>${itemRequest}</itemRequest></AddItem>`, true),
  );
  const requestId = Number(pick(addXml, "RequestId"));
  const itemId = Number(pick(addXml, "ItemId"));
  if (!requestId || !itemId) throw new TraderaError(`Oväntat svar från AddItem: ${addXml.slice(0, 300)}`);

  for (const img of input.images.slice(0, 10)) {
    const format = IMAGE_FORMAT[img.mime];
    if (!format) continue;
    await soap(
      RESTRICTED_URL,
      "AddItemImage",
      envelope(
        c,
        `<AddItemImage xmlns="${NS}">${el("requestId", requestId)}${el("imageData", img.data.toString("base64"))}${el("imageFormat", format)}${el("hasMega", true)}</AddItemImage>`,
        true,
      ),
    );
  }

  await soap(
    RESTRICTED_URL,
    "AddItemCommit",
    envelope(c, `<AddItemCommit xmlns="${NS}">${el("requestId", requestId)}</AddItemCommit>`, true),
  );

  return {
    itemId,
    requestId,
    url: c.sandbox ? `https://www.tradera.com/item/${itemId}?sandbox=1` : `https://www.tradera.com/item/${itemId}`,
    demo: false,
  };
}

/** Tradera processes AddItem asynchronously; this tells whether the request went through. */
export async function getRequestResult(requestId: number): Promise<{ code: string; message: string } | null> {
  const c = config();
  if (!c?.token) return null;
  const xml = await soap(
    RESTRICTED_URL,
    "GetRequestResults",
    envelope(c, `<GetRequestResults xmlns="${NS}"><requestIds>${el("int", requestId)}</requestIds></GetRequestResults>`, true),
  );
  const code = pick(xml, "ResultCode");
  if (!code) return null;
  return { code, message: pick(xml, "Message") ?? "" };
}
