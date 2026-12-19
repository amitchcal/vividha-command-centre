// Public web view of the latest sent newsletter (US-29 subscriber flow): the welcome email links here,
// so anyone who joins mid-week can read the current issue. No login; only published newsletters are shown.
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const SLUG = /^[a-z0-9-]{2,40}$/;

export async function GET(_req: Request, ctx: { params: Promise<{ brand: string }> }) {
  const { brand } = await ctx.params;
  if (!SLUG.test(brand)) return new Response("Not found", { status: 404 });
  const { data } = await db().from("content_items").select("meta, published_at")
    .eq("brand_id", brand).eq("channel", "email").eq("type", "newsletter").eq("status", "published")
    .order("published_at", { ascending: false }).limit(1).maybeSingle();
  const html = typeof data?.meta?.html === "string" ? (data.meta.html as string) : "";
  if (!html.startsWith("<!DOCTYPE html>")) {
    return new Response("<!DOCTYPE html><title>AI brief this week</title><p style=\"font-family:sans-serif\">The first issue is on its way.</p>",
      { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  // The unsubscribe link only works inside an email; on the web it is replaced by a plain note.
  const page = html.replace(/<a href="\{\{ ?unsubscribe ?\}\}"[^>]*>Unsubscribe<\/a>/g, "unsubscribe from the link in the email")
    .replace(/\{\{ ?unsubscribe ?\}\}/g, "#");
  return new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
}
