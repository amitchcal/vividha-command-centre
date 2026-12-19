// Called by the newsletter job right after the hand-off: mails the proof once to the brand's proof address.
// No sign-in needed because it can only send the one proof per issue, and only to the brand's own mailbox.
import { sendProof } from "@/lib/proof";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({} as { id?: string }));
  const id = String((body as { id?: string }).id ?? "");
  if (!UUID.test(id)) return Response.json({ ok: false, note: "Bad id" }, { status: 400 });
  const r = await sendProof(id);
  return Response.json(r, { status: r.ok ? 200 : 502 });
}
