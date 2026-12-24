// Sync the unsubscribe record from Brevo (CEO, 24 Dec). Reads every contact on each brand's newsletter list,
// records anyone who left, and marks anyone who came back. Read-only towards Brevo.
import { db } from "./db";
import { cfg } from "./config";
import { unsubState, type BrevoContact } from "./unsubCore";

const BREVO = "https://api.brevo.com/v3";

export async function syncUnsubscribes(): Promise<{ ok: boolean; checked: number; left: number; newlyLeft: number; back: number; note?: string }> {
  if (!cfg.brevoKey) return { ok: false, checked: 0, left: 0, newlyLeft: 0, back: 0, note: "Brevo key missing" };
  const { data: profiles } = await db().from("brand_profiles").select("brand_id,extras");
  let checked = 0, left = 0, newlyLeft = 0, back = 0;
  for (const p of profiles ?? []) {
    const listId = (p.extras as { brevo?: { list_ids?: number[] } } | null)?.brevo?.list_ids?.[0];
    if (!listId) continue;
    const contacts: BrevoContact[] = [];
    for (let offset = 0; offset < 20000; offset += 500) {
      const r = await fetch(`${BREVO}/contacts/lists/${listId}/contacts?limit=500&offset=${offset}`, { headers: { "api-key": cfg.brevoKey, accept: "application/json" }, cache: "no-store" });
      if (!r.ok) return { ok: false, checked, left, newlyLeft, back, note: `Brevo ${r.status} for list ${listId}` };
      const page = ((await r.json()) as { contacts?: BrevoContact[] }).contacts ?? [];
      contacts.push(...page);
      if (page.length < 500) break;
    }
    const { data: known } = await db().from("newsletter_unsubscribes").select("email,resubscribed_at").eq("brand_id", p.brand_id);
    const open = new Set((known ?? []).filter((k) => !k.resubscribed_at).map((k) => k.email));
    const now = new Date().toISOString();
    for (const c of contacts) {
      checked++;
      const email = c.email.toLowerCase();
      const st = unsubState(c, listId);
      if (st.left) {
        left++;
        if (open.has(email)) continue;
        newlyLeft++;
        const at = c.modifiedAt ? new Date(c.modifiedAt).toISOString() : now;
        await db().from("newsletter_unsubscribes").upsert({ brand_id: p.brand_id, email, first_name: (c.attributes?.FIRSTNAME as string) || null, reason: st.reason, unsubscribed_at: at, detected_at: now, resubscribed_at: null }, { onConflict: "brand_id,email" });
        await db().from("newsletter_subscribers").update({ unsubscribed_at: at, updated_at: now }).eq("brand_id", p.brand_id).eq("email", email);
      } else if (open.has(email)) {
        back++;
        await db().from("newsletter_unsubscribes").update({ resubscribed_at: now }).eq("brand_id", p.brand_id).eq("email", email);
        await db().from("newsletter_subscribers").update({ unsubscribed_at: null, updated_at: now }).eq("brand_id", p.brand_id).eq("email", email);
      }
    }
  }
  return { ok: true, checked, left, newlyLeft, back };
}
