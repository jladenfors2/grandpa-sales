import { after, NextResponse, type NextRequest } from "next/server";
import { createItem, isSupportedImage } from "@/lib/items";
import { runAppraisal } from "@/lib/appraise";

// Create an item from uploaded photos, then appraise it in the background.
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const notes = String(form.get("notes") ?? "");
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return NextResponse.json({ error: "Lägg till minst en bild." }, { status: 400 });
  }
  const bad = files.find((f) => !isSupportedImage(f.type));
  if (bad) {
    return NextResponse.json({ error: `Unsupported image type: ${bad.type || bad.name}` }, { status: 400 });
  }
  const images = await Promise.all(
    files.map(async (f) => ({ data: Buffer.from(await f.arrayBuffer()), mime: f.type })),
  );
  const id = createItem(notes, images);
  if (form.get("appraise") !== "false") {
    after(() => runAppraisal(id));
  }
  return NextResponse.json({ id });
}
