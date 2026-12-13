import { NextResponse, type NextRequest } from "next/server";
import { addImages, getItem, isSupportedImage } from "@/lib/items";

// Add more photos to an existing item.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/items/[id]/images">) {
  const id = Number((await ctx.params).id);
  if (!getItem(id)) return NextResponse.json({ error: "Hittades inte" }, { status: 404 });
  const form = await req.formData();
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.some((f) => !isSupportedImage(f.type))) {
    return NextResponse.json({ error: "Bildformatet stöds inte" }, { status: 400 });
  }
  addImages(
    id,
    await Promise.all(files.map(async (f) => ({ data: Buffer.from(await f.arrayBuffer()), mime: f.type }))),
  );
  return NextResponse.json({ ok: true });
}
