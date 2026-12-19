// Offline tests for WhatsApp approval: signature check, parsing, owner-only, two-step confirm, one-time code, change requests.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handle, parseInbound, verifySignature, waCfg, type Store, type Item } from "../lib/whatsapp.ts";

let pass = 0;
const t = async (n: string, f: () => unknown) => { await f(); pass++; console.log(`ok ${pass} ${n}`); };
const ID = "7ac2aebf-7794-497d-8e65-ba8555ec2276";
const c = { ...waCfg({}), owner: "919800000000", appSecret: "s", token: "t", phoneId: "p" };

function world(status = "needs_approval") {
  const st = { item: { id: ID, title: "OpenAI: agents are 76% of output", status, type: "newsletter" } as Item,
    codes: new Map<string, { kind: string; used: boolean }>(), seen: new Set<string>(), awaiting: null as string | null,
    approved: 0, comments: [] as string[], sent: [] as any[] };
  const store: Store = {
    item: async (id) => (id === ID ? st.item : null), subscribers: async () => 12,
    seen: async (m) => { if (st.seen.has(m)) return true; st.seen.add(m); return false; },
    newCode: async (id, kind) => { const code = `c${st.codes.size}`; st.codes.set(code, { kind, used: false }); if (kind === "await_comment") st.awaiting = id; return code; },
    useCode: async (_id, code) => { const x = st.codes.get(code); if (!x || x.used || x.kind !== "confirm") return false; x.used = true; return true; },
    takeAwaitComment: async () => { const a = st.awaiting; st.awaiting = null; return a; },
    approve: async () => { st.approved++; st.item.status = "scheduled"; return { ok: true, note: "sent" }; },
    addComment: async (_id, txt) => { st.comments.push(txt); },
  };
  const send = async (p: any) => { st.sent.push(p); return { ok: true, note: "sent" }; };
  let n = 0;
  const ev = (kind: "button" | "text", data: string, from = c.owner) => handle({ from, msgId: `m${n++}`, kind, data }, c, store, send);
  return { st, ev, store, send };
}

await t("signature: valid accepted, tampered rejected", () => {
  const raw = '{"a":1}'; const sig = "sha256=" + crypto.createHmac("sha256", "s").update(raw).digest("hex");
  assert.ok(verifySignature(raw, sig, "s")); assert.ok(!verifySignature(raw + " ", sig, "s")); assert.ok(!verifySignature(raw, null, "s"));
});
await t("parse template quick reply, reply button and text", () => {
  const b = { entry: [{ changes: [{ value: { messages: [
    { from: "1", id: "a", type: "button", button: { payload: `approve:${ID}`, text: "Approve" } },
    { from: "1", id: "b", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "cancel:x", title: "Cancel" } } },
    { from: "1", id: "c", type: "text", text: { body: "logo smaller" } } ] } }] }] };
  const p = parseInbound(b); assert.deepEqual(p.map((x) => [x.kind, x.data]), [["button", `approve:${ID}`], ["button", "cancel:x"], ["text", "logo smaller"]]);
});
await t("stranger's number is ignored, nothing sent", async () => { const w = world(); assert.match(await w.ev("button", `approve:${ID}`, "910000000000"), /not the owner/); assert.equal(w.st.sent.length, 0); });
await t("Approve asks to confirm; does not send", async () => { const w = world(); await w.ev("button", `approve:${ID}`); assert.equal(w.st.approved, 0); assert.equal(w.st.sent[0].type, "interactive"); assert.match(w.st.sent[0].interactive.body.text, /12 subscribers/); });
await t("Yes, send now with the right code approves once", async () => {
  const w = world(); await w.ev("button", `approve:${ID}`); const id = w.st.sent[0].interactive.action.buttons[0].reply.id;
  assert.equal(await w.ev("button", id), "approved"); assert.equal(w.st.approved, 1);
  assert.equal(await w.ev("button", id), "not waiting"); assert.equal(w.st.approved, 1);
});
await t("forged or reused code is refused", async () => { const w = world(); await w.ev("button", `approve:${ID}`); assert.equal(await w.ev("button", `confirm:${ID}:zzzz`), "code rejected"); assert.equal(w.st.approved, 0); });
await t("approved issue cannot be approved again", async () => { const w = world("scheduled"); assert.equal(await w.ev("button", `approve:${ID}`), "not waiting"); });
await t("duplicate webhook delivery handled once", async () => { const w = world(); const e = { from: c.owner, msgId: "same", kind: "button" as const, data: `approve:${ID}` };
  await handle(e, c, w.store, w.send); assert.match(await handle(e, c, w.store, w.send), /duplicate/); assert.equal(w.st.sent.length, 1); });
await t("Request changes then typed text saves a comment", async () => { const w = world(); await w.ev("button", `changes:${ID}`); assert.equal(await w.ev("text", "Make the logo smaller"), "comment saved"); assert.deepEqual(w.st.comments, ["Make the logo smaller"]); assert.equal(w.st.approved, 0); });
await t("random text without a pending request gets help only", async () => { const w = world(); assert.equal(await w.ev("text", "hi"), "help"); assert.equal(w.st.comments.length, 0); });
await t("cancel sends nothing", async () => { const w = world(); assert.equal(await w.ev("button", `cancel:${ID}`), "cancelled"); assert.equal(w.st.approved, 0); });
console.log(`\n${pass} checks passed.`);
