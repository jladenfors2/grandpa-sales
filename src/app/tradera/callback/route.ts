import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { finishLogin } from "@/lib/tradera";

/**
 * Tradera redirects here after the user approves the app (set this URL as the
 * "accept return URL" for your app in the Tradera developer portal).
 * It passes userId and, depending on app settings, the token itself.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const userId = Number(q.get("userId") ?? q.get("userid"));
  let target = "/settings?connected=1";
  if (!userId) {
    target = "/settings?error=" + encodeURIComponent("Tradera skickade inget användar-id.");
  } else {
    try {
      await finishLogin(userId, q.get("token"), q.get("exp"));
    } catch (e) {
      target = "/settings?error=" + encodeURIComponent(e instanceof Error ? e.message : String(e));
    }
  }
  redirect(target);
}
