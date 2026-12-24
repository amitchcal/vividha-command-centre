// Called every 6 hours by Supabase pg_cron, and by the "Check now" button: syncs who unsubscribed from Brevo.
// No sign-in needed: it only reads Brevo and updates our own record.
import { syncUnsubscribes } from "@/lib/unsubSync";

export const dynamic = "force-dynamic";

export async function POST() {
  const r = await syncUnsubscribes();
  return Response.json(r, { status: r.ok ? 200 : 502 });
}
export const GET = POST;
