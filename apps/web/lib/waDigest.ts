// Sends the "approvals waiting" WhatsApp digest. Safe to call often: it only sends when the waiting set changed,
// at most every 2 hours, and only to the owner's own number. Called by the Supabase schedule (see migration 34).
import { db } from "./db";
import { loadPending } from "./pending";
import { graphSender, waCfg, waReady } from "./whatsapp";
import { digestKey, digestTemplate, shouldSend } from "./waDigestCore";

export async function sendDigest(now = Date.now()): Promise<{ ok: boolean; sent: boolean; note: string }> {
  const c = waCfg();
  if (!waReady(c)) return { ok: true, sent: false, note: "WhatsApp is not set up yet (WHATSAPP_* settings missing in Vercel)" };
  // Newsletters keep their own message with Approve buttons (notifyWaiting); the digest covers everything else.
  const rows = (await loadPending(500)).filter((r) => r.type !== "newsletter");
  const { data: last } = await db().from("wa_state").select("code,created_at").eq("kind", "digest").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const d = shouldSend(rows, last as { code: string; created_at: string } | null, now);
  if (!d.send) return { ok: true, sent: false, note: d.why };
  const name = (process.env.WHATSAPP_DIGEST_TEMPLATE || "approvals_waiting").trim();
  const r = await graphSender(c)(digestTemplate(c, rows, name));
  if (r.ok) await db().from("wa_state").insert({ kind: "digest", code: digestKey(rows), expires_at: new Date(now + 30 * 86400000).toISOString() });
  return { ok: r.ok, sent: r.ok, note: r.note };
}
