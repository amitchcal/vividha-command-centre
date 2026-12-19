// Called by the newsletter job after the proof: tells Amit on WhatsApp that the issue is waiting.
// No sign-in needed: it sends at most one message per issue, and only to the owner's own number.
import { notifyWaiting } from "@/lib/waStore";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { id?: string };
  const id = String(body.id ?? "");
  if (!UUID.test(id)) return Response.json({ ok: false, note: "Bad id" }, { status: 400 });
  const r = await notifyWaiting(id);
  return Response.json(r, { status: r.ok ? 200 : 502 });
}
