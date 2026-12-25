// Proof email (CEO, 20 Dec): before approving, the issue is mailed to the CEO exactly as readers will see it,
// with a banner on top linking to the approval page. Nothing goes to subscribers from here.
import { db } from "./db";
import { cfg } from "./config";

const SITE = "https://vividha-command-centre.vercel.app";
type BrevoSettings = { sender_email?: string; sender_name?: string; reply_to?: string; proof_to?: string };

/** The newsletter HTML as a reader would get it, with the unsubscribe placeholder made harmless. */
export function readerHtml(html: string): string {
  return html.replace(/\{\{ ?unsubscribe ?\}\}/g, "#");
}

function withBanner(html: string, itemId: string): string {
  const url = `${SITE}/content/${itemId}/preview`;
  const banner = `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:#c9a227;"><tr><td align="center" style="padding:14px 12px;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#111111;">
<b>PROOF: not yet sent to subscribers.</b> Check the look and the content, then
<a href="${url}" style="color:#111111;font-weight:bold;text-decoration:underline;">open the approval page</a> to approve or ask for changes.</td></tr></table>`;
  return readerHtml(html).replace(/(<body[^>]*>)/i, `$1\n${banner}`);
}

export async function sendProof(itemId: string, opts: { force?: boolean } = {}): Promise<{ ok: boolean; note: string }> {
  if (!cfg.brevoKey) return { ok: false, note: "BREVO_API_KEY is not set in Vercel" };
  const { data: item } = await db().from("content_items").select("id,brand_id,type,status,title,meta").eq("id", itemId).maybeSingle();
  if (!item || item.type !== "newsletter") return { ok: false, note: "Not a newsletter" };
  if (!opts.force && (item.status !== "needs_approval" || item.meta?.proof_sent_at)) return { ok: true, note: "Proof already sent or not waiting" };
  const html = typeof item.meta?.html === "string" ? (item.meta.html as string) : "";
  if (!html.startsWith("<!DOCTYPE html>")) return { ok: false, note: "This issue has no designed HTML to send" };
  const { data: profile } = await db().from("brand_profiles").select("extras").eq("brand_id", item.brand_id).maybeSingle();
  const bv = ((profile?.extras as { brevo?: BrevoSettings } | null)?.brevo ?? {}) as BrevoSettings;
  // proof_to may list several addresses, comma-separated (CEO, 25 Dec: domain, Gmail and Yahoo inbox tests).
  // Each gets its own email, so each inbox is tested on its own.
  const list = (bv.proof_to || bv.reply_to || bv.sender_email || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!list.length || !bv.sender_email) return { ok: false, note: "No sender or proof address in the brand's Brevo settings" };
  const sent: string[] = [], failed: string[] = [];
  for (const to of list) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", cache: "no-store",
      headers: { "api-key": cfg.brevoKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: bv.sender_name || "AI brief this week", email: bv.sender_email }, to: [{ email: to }],
        subject: `[Proof] ${item.title || "This week's issue"}`, htmlContent: withBanner(html, item.id), tags: ["proof"],
      }),
    });
    if (r.ok) sent.push(to); else failed.push(`${to} (Brevo ${r.status}: ${(await r.text()).slice(0, 120)})`);
  }
  if (!sent.length) return { ok: false, note: `Proof not sent: ${failed.join("; ")}` };
  await db().from("content_items").update({ meta: { ...(item.meta ?? {}), proof_sent_at: new Date().toISOString(), proof_to: sent.join(", ") } }).eq("id", item.id);
  return { ok: true, note: `Proof sent to ${sent.join(", ")}${failed.length ? `; failed: ${failed.join("; ")}` : ""}` };
}
