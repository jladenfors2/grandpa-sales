import type { NextRequest } from "next/server";
import { readImage } from "@/lib/items";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/images/[name]">) {
  const { name } = await ctx.params;
  const ext = name.split(".").pop() ?? "";
  try {
    const data = readImage(name);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        // Filenames contain a random UUID, so they never change.
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
