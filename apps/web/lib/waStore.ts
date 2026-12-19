// Supabase-backed Store for WhatsApp approval, plus the "issue is waiting" notification.
import crypto from "node:crypto";
import { db } from "./db";
import { cfg } from "./config";
import { callAgent } from "./publish";
import { NEWSLETTER_PUBLISHER } from "./content";
import { graphSender, readyTemplate, waCfg, waReady, type Store } from "./whatsapp";

async function listCount(brand: string): Promise<number> {
  const { data: p } = await db().from("brand_profiles").select("extras").eq("brand_id", brand).maybeSingle();
  const listId = (p?.extras as { brevo?: { list_ids?: number[] } } | null)?.brevo?.list_ids?.[0];
  if (listId && cfg.brevoKey) {
    try {
      const r = await fetch(`https://api.brevo.com/v3/contacts/lists/${listId}`, { headers: { "api-key": cfg.brevoKey, accept: "application/json" }, cache: "no-store" });
      if (r.ok) { const j = await r.json(); if (typeof j.uniqueSubscribers === "number") return j.uniqueSubscribers; if (typeof j.totalSubscribers === "number") return j.totalSubscribers; }
    } catch { /* fall back to our own count */ }
  }
  const { count } = await db().from("newsletter_subscribers").select("id", { count: "exact", head: true }).eq("brand_id", brand).eq("brevo_ok", true);
  return count ?? 0;
}

export function supabaseStore(): Store {
  const now = () => new Date().toISOString();
  return {
    async item(id) {
      const { data } = await db().from("content_items").select("id,title,status,type").eq("id", id).maybeSingle();
      return data ? { id: data.id, title: data.title ?? "this week's issue", status: data.status, type: data.type } : null;
    },
    async subscribers() { return listCount(cfg.defaultBrand); },
    async seen(msgId) {
      const { data } = await db().from("wa_state").select("id").eq("kind", "seen").eq("code", msgId).maybeSingle();
      if (data) return true;
      await db().from("wa_state").insert({ kind: "seen", code: msgId, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() });
      return false;
    },
    async newCode(itemId, kind, minutes) {
      const code = crypto.randomBytes(4).toString("hex");
      if (kind === "await_comment") await db().from("wa_state").update({ used_at: now() }).eq("kind", "await_comment").is("used_at", null);
      await db().from("wa_state").insert({ kind, content_item_id: itemId, code, expires_at: new Date(Date.now() + minutes * 60000).toISOString() });
      return code;
    },
    async useCode(itemId, code) {
      const { data } = await db().from("wa_state").update({ used_at: now() })
        .eq("kind", "confirm").eq("content_item_id", itemId).eq("code", code).is("used_at", null).gt("expires_at", now()).select("id");
      return (data?.length ?? 0) > 0;
    },
    async takeAwaitComment() {
      const { data } = await db().from("wa_state").select("id,content_item_id").eq("kind", "await_comment").is("used_at", null)
        .gt("expires_at", now()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!data) return null;
      await db().from("wa_state").update({ used_at: now() }).eq("id", data.id);
      return data.content_item_id;
    },
    async approve(itemId) {
      const { data, error } = await db().rpc("decide_item", { p_item: itemId, p_decision: "approved", p_via: "whatsapp", p_reason: "Approved on WhatsApp" });
      if (error || !data) return { ok: false, note: error?.message || "not waiting" };
      const it = data as { id: string; brand_id: string; agent_id?: string | null };
      const r = await callAgent(NEWSLETTER_PUBLISHER.path, { brand_id: it.brand_id, content_item_id: it.id, agent_id: it.agent_id ?? undefined });
      await db().from("audit_log").insert({ brand_id: it.brand_id, actor: "ceo:whatsapp", action: "publish_requested", entity: "content_item", entity_id: it.id, details: { ok: r.ok, note: r.note, via: "whatsapp" } });
      return r;
    },
    async addComment(itemId, textBody) {
      const { data: item } = await db().from("content_items").select("meta").eq("id", itemId).maybeSingle();
      const meta = (item?.meta ?? {}) as Record<string, unknown>;
      const comments = [...(Array.isArray(meta.review_comments) ? meta.review_comments : []), { at: now(), text: textBody, via: "whatsapp" }];
      await db().from("content_items").update({ meta: { ...meta, review_comments: comments } }).eq("id", itemId);
    },
  };
}

/** Sends the "issue is waiting" WhatsApp to Amit, once per issue. Safe to call repeatedly. */
export async function notifyWaiting(itemId: string): Promise<{ ok: boolean; note: string }> {
  const c = waCfg();
  if (!waReady(c)) return { ok: false, note: "WhatsApp is not set up yet (WHATSAPP_* settings missing in Vercel)" };
  const { data: item } = await db().from("content_items").select("id,brand_id,title,type,status").eq("id", itemId).maybeSingle();
  if (!item || item.type !== "newsletter" || item.status !== "needs_approval") return { ok: false, note: "Not a newsletter waiting for approval" };
  const { data: done } = await db().from("wa_state").select("id").eq("kind", "notified").eq("content_item_id", itemId).maybeSingle();
  if (done) return { ok: true, note: "Already notified" };
  const n = await listCount(item.brand_id);
  const r = await graphSender(c)(readyTemplate(c, { id: item.id, title: item.title ?? "This week's issue" }, n));
  if (r.ok) await db().from("wa_state").insert({ kind: "notified", content_item_id: itemId, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() });
  return r;
}
