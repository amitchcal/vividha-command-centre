// Called on a schedule (Supabase pg_cron, every 2 hours in the day): tells the CEO on WhatsApp what is waiting.
// No sign-in needed: it only ever messages the owner's own number, at most every 2 hours, and only when something new waits.
import { sendDigest } from "@/lib/waDigest";

export const dynamic = "force-dynamic";

export async function POST() {
  const r = await sendDigest();
  return Response.json(r, { status: r.ok ? 200 : 502 });
}
export const GET = POST;
