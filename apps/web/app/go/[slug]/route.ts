// Stable short links for the newsletter (CEO, 26 Dec): the email links to /go/<slug>, and the target can change
// later (e.g. from the audio file to the YouTube video once it is posted) without editing a sent email.
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data } = await db().from("short_links").select("target").eq("slug", slug).maybeSingle();
  const target = data?.target && /^https:\/\//.test(data.target) ? data.target : "https://vividhaenterprise.com";
  return Response.redirect(target, 302);
}
