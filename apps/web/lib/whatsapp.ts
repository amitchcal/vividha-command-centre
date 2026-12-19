// WhatsApp approval (option 3, CEO 20 Dec). Amit gets a message when an issue is waiting; he can open the
// full email preview, approve (with a second "Yes, send now" tap and a one-time code) or type a change request.
// Only his own number is obeyed. Everything here is plain functions with a small Store, so it is unit-tested.
import crypto from "node:crypto";

export type WaCfg = {
  token: string; phoneId: string; appSecret: string; verifyToken: string;
  owner: string;              // Amit's number, digits only with country code, e.g. 9198xxxxxxxx
  template: string; lang: string; site: string;
};

export function waCfg(e: NodeJS.ProcessEnv = process.env): WaCfg {
  const v = (k: string, d = "") => (e[k] || d).trim();
  return {
    token: v("WHATSAPP_TOKEN"), phoneId: v("WHATSAPP_PHONE_NUMBER_ID"), appSecret: v("WHATSAPP_APP_SECRET"),
    verifyToken: v("WHATSAPP_VERIFY_TOKEN"), owner: v("WHATSAPP_OWNER").replace(/\D/g, ""),
    template: v("WHATSAPP_TEMPLATE", "newsletter_ready"), lang: v("WHATSAPP_TEMPLATE_LANG", "en"),
    site: v("SITE_URL", "https://vividha-command-centre.vercel.app"),
  };
}
export const waReady = (c: WaCfg) => !!(c.token && c.phoneId && c.appSecret && c.owner);

/** Meta signs the raw body with the app secret (X-Hub-Signature-256: sha256=<hex>). */
export function verifySignature(raw: string, header: string | null, secret: string): boolean {
  if (!header?.startsWith("sha256=") || !secret) return false;
  const want = crypto.createHmac("sha256", secret).update(raw, "utf8").digest("hex");
  const got = header.slice(7);
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export type Inbound = { from: string; msgId: string; kind: "button" | "text" | "other"; data: string };

/** Pulls messages out of a webhook body. Template quick replies arrive as "button", reply buttons as "interactive". */
export function parseInbound(body: any): Inbound[] {
  const out: Inbound[] = [];
  for (const entry of body?.entry ?? []) for (const ch of entry?.changes ?? []) for (const m of ch?.value?.messages ?? []) {
    const base = { from: String(m.from ?? ""), msgId: String(m.id ?? "") };
    if (m.type === "button") out.push({ ...base, kind: "button", data: String(m.button?.payload ?? m.button?.text ?? "") });
    else if (m.type === "interactive") out.push({ ...base, kind: "button", data: String(m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id ?? "") });
    else if (m.type === "text") out.push({ ...base, kind: "text", data: String(m.text?.body ?? "") });
    else out.push({ ...base, kind: "other", data: String(m.type ?? "") });
  }
  return out;
}

// ---------- outgoing messages ----------
export type Send = (payload: Record<string, unknown>) => Promise<{ ok: boolean; note: string }>;

export function graphSender(c: WaCfg, f: typeof fetch = fetch): Send {
  return async (payload) => {
    const r = await f(`https://graph.facebook.com/v25.0/${c.phoneId}/messages`, {
      method: "POST", cache: "no-store",
      headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: c.owner, ...payload }),
    });
    const t = await r.text();
    return { ok: r.ok, note: r.ok ? "sent" : `WhatsApp ${r.status}: ${t.slice(0, 200)}` };
  };
}

export const text = (body: string) => ({ type: "text", text: { body: body.slice(0, 4000), preview_url: true } });

export function readyTemplate(c: WaCfg, item: { id: string; title: string }, subscribers: number) {
  return {
    type: "template",
    template: {
      name: c.template, language: { code: c.lang },
      components: [
        { type: "body", parameters: [{ type: "text", text: item.title.slice(0, 200) }, { type: "text", text: String(subscribers) }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: item.id }] },
        { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: `approve:${item.id}` }] },
        { type: "button", sub_type: "quick_reply", index: "2", parameters: [{ type: "payload", payload: `changes:${item.id}` }] },
      ],
    },
  };
}

export function confirmButtons(item: { id: string; title: string }, subscribers: number, code: string) {
  return {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: `Send "${item.title.slice(0, 120)}" to ${subscribers} subscribers now? This cannot be undone.` },
      action: { buttons: [
        { type: "reply", reply: { id: `confirm:${item.id}:${code}`, title: "Yes, send now" } },
        { type: "reply", reply: { id: `cancel:${item.id}`, title: "Cancel" } },
      ] },
    },
  };
}

// ---------- the conversation ----------
export type Item = { id: string; title: string; status: string; type: string };
export interface Store {
  item(id: string): Promise<Item | null>;
  subscribers(): Promise<number>;
  seen(msgId: string): Promise<boolean>;                      // true if this message was handled before (records it)
  newCode(itemId: string, kind: "confirm" | "await_comment", minutes: number): Promise<string>;
  useCode(itemId: string, code: string): Promise<boolean>;   // one-time confirm code, unexpired
  takeAwaitComment(): Promise<string | null>;                 // item waiting for a typed change, if any (consumed)
  approve(itemId: string): Promise<{ ok: boolean; note: string }>;
  addComment(itemId: string, text: string): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handle(ev: Inbound, c: WaCfg, store: Store, send: Send): Promise<string> {
  if (ev.from.replace(/\D/g, "") !== c.owner) return "ignored: not the owner";
  if (!ev.msgId || (await store.seen(ev.msgId))) return "ignored: duplicate";
  const preview = (id: string) => `${c.site}/content/${id}/preview`;

  if (ev.kind === "button") {
    const [action, id, code] = ev.data.split(":");
    if (!UUID.test(id ?? "")) { await send(text("That button has expired. Open the Command Centre to review.")); return "bad id"; }
    const item = await store.item(id);
    if (!item || item.type !== "newsletter") { await send(text("I could not find that issue.")); return "no item"; }
    const waiting = item.status === "needs_approval";

    if (action === "approve") {
      if (!waiting) { await send(text(`This issue is no longer waiting (status: ${item.status}). Nothing was sent.`)); return "not waiting"; }
      const n = await store.subscribers();
      const fresh = await store.newCode(id, "confirm", 15);
      await send(confirmButtons(item, n, fresh));
      return "asked to confirm";
    }
    if (action === "confirm") {
      if (!waiting) { await send(text(`Already handled (status: ${item.status}). Nothing more was sent.`)); return "not waiting"; }
      if (!code || !(await store.useCode(id, code))) { await send(text("That confirmation has expired (15 minutes). Tap Approve again.")); return "code rejected"; }
      const r = await store.approve(id);
      await send(text(r.ok ? `Approved. "${item.title}" is going to the list now. Report: ${preview(id)}` : `Approved, but sending did not start: ${r.note}. Open ${preview(id)}`));
      return r.ok ? "approved" : "approved, send failed";
    }
    if (action === "cancel") { await send(text("Cancelled. Nothing was sent; the issue is still waiting.")); return "cancelled"; }
    if (action === "changes") {
      if (!waiting) { await send(text(`This issue is no longer waiting (status: ${item.status}).`)); return "not waiting"; }
      await store.newCode(id, "await_comment", 30);
      await send(text("Type what should change, in one message (look or content). The issue stays waiting."));
      return "awaiting comment";
    }
    await send(text("I did not understand that button.")); return "unknown action";
  }

  if (ev.kind === "text") {
    const id = await store.takeAwaitComment();
    if (id && ev.data.trim()) {
      await store.addComment(id, ev.data.trim().slice(0, 2000));
      await send(text(`Saved your change request. The issue is still waiting; ask Claude to apply it, then review: ${preview(id)}`));
      return "comment saved";
    }
    await send(text(`Use the buttons on the review message, or open ${c.site}/pending`));
    return "help";
  }
  return "ignored: unsupported type";
}
