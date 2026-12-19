// WhatsApp webhook (option 3): Meta's GET handshake, then signed POSTs with Amit's button taps and replies.
// Every POST is checked against the app secret; only the owner's number is obeyed (see lib/whatsapp.ts).
import { handle, parseInbound, graphSender, verifySignature, waCfg, waReady } from "@/lib/whatsapp";
import { supabaseStore } from "@/lib/waStore";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const c = waCfg();
  if (u.searchParams.get("hub.mode") === "subscribe" && c.verifyToken && u.searchParams.get("hub.verify_token") === c.verifyToken)
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const c = waCfg();
  const raw = await req.text();
  if (!waReady(c) || !verifySignature(raw, req.headers.get("x-hub-signature-256"), c.appSecret)) return new Response("Forbidden", { status: 403 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  const store = supabaseStore();
  const send = graphSender(c);
  for (const ev of parseInbound(body)) {
    try { console.log("whatsapp", ev.kind, await handle(ev, c, store, send)); }
    catch (e) { console.error("whatsapp handler", e); }
  }
  return new Response("ok", { status: 200 }); // always 200 so Meta does not retry handled events
}
