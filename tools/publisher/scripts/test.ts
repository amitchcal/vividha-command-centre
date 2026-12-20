// Offline tests: rules, dry run, claim-once, success path per channel, failure and retry counting.
// Supabase, Composio and the platforms are all mocked; nothing leaves this process.
import assert from "node:assert/strict";
import { Composio } from "../src/composio.js";
import { Db } from "../src/db.js";
import { readEnv, type Env } from "../src/env.js";
import { checkItem, runOnce, MAX_ATTEMPTS } from "../src/run.js";
import { escapeCommentary, linkedinBlockers } from "../src/channels/linkedin.js";
import type { Channel, Item } from "../src/types.js";

let pass = 0;
const t = async (name: string, fn: () => unknown) => { await fn(); pass++; console.log(`ok ${pass} ${name}`); };

const NOW = new Date("2026-12-27T14:05:00Z");
const VIDEO = "https://x.supabase.co/storage/v1/object/public/media/vividha/d1.mp4";
const env = (o: Partial<Env> = {}): Env => ({ ...readEnv({}), supabaseUrl: "https://x.supabase.co", supabaseKey: "k", composioKey: "c", enabled: true, dryRun: false, ...o });
const ch = (platform: string, o: Partial<Channel> = {}): Channel => ({ platform, status: "connected", auto_publish: true, account_ref: platform === "linkedin_personal" ? "urn:li:person:abc" : "17841400000000", composio_account_id: `ca_${platform}`, ...o });
const item = (channel: string, o: Partial<Item> = {}): Item => ({
  id: `00000000-0000-0000-0000-00000000000${"yifl".indexOf(channel[0]) + 1}`, brand_id: "vividha", channel, type: "reel", status: "scheduled",
  title: "Agents do 76% of the work", body: channel === "linkedin_personal" ? "Post text (with brackets) #AI\n\nWatch: [YouTube link]" : "Caption #AI",
  hashtags: ["#AI", "#Shorts"], meta: { description: "Desc" }, media_refs: [{ kind: "video", url: VIDEO }],
  scheduled_at: "2026-12-27T14:00:00Z", publish_attempts: 0, plan_day: 1, week_plan_id: "11111111-1111-1111-1111-111111111111", ...o,
});

// ---------- pure rules ----------
await t("safe defaults: off and dry run", () => { const e = readEnv({}); assert.equal(e.enabled, false); assert.equal(e.dryRun, true); });
await t("due, connected, auto ON → OK", () => assert.equal(checkItem(item("youtube"), ch("youtube"), NOW, env()), null));
await t("auto-publish off blocks", () => assert.match(checkItem(item("youtube"), ch("youtube", { auto_publish: false }), NOW, env())!, /Auto-publish is off/));
await t("not connected blocks", () => assert.match(checkItem(item("youtube"), ch("youtube", { status: "limited" }), NOW, env())!, /limited/));
await t("unapproved blocks", () => assert.match(checkItem(item("youtube", { status: "needs_approval" }), ch("youtube"), NOW, env())!, /needs_approval/));
await t("not due blocks", () => assert.match(checkItem(item("youtube", { scheduled_at: "2026-12-27T15:00:00Z" }), ch("youtube"), NOW, env())!, /not due/));
await t("stale blocks", () => assert.match(checkItem(item("youtube", { scheduled_at: "2026-12-27T01:00:00Z" }), ch("youtube"), NOW, env())!, /late/));
await t("missing video blocks video channels", () => assert.match(checkItem(item("instagram", { media_refs: [] }), ch("instagram"), NOW, env())!, /no video/));
await t("too many attempts blocks", () => assert.match(checkItem(item("youtube", { publish_attempts: MAX_ATTEMPTS }), ch("youtube"), NOW, env())!, /too many/));
await t("LinkedIn placeholder blocks", () => assert.match(checkItem(item("linkedin_personal"), ch("linkedin_personal"), NOW, env())!, /YouTube link/));
await t("LinkedIn experience gap blocks", () => assert.ok(linkedinBlockers("x [my experience: a time when] y")));
await t("manual test item ignores time window", () => { const i = item("youtube", { scheduled_at: "2026-12-20T00:00:00Z" }); assert.equal(checkItem(i, ch("youtube"), NOW, env({ onlyItem: i.id })), null); });
await t("LinkedIn escaping keeps hashtags", () => assert.equal(escapeCommentary("a (b) #AI # x_y"), "a \\(b\\) #AI \\# x\\_y"));

// ---------- mocked world ----------
type World = { items: Item[]; channels: Channel[]; log: any[]; calls: string[] };
function mockFetch(w: World, opts: { failYouTube?: boolean } = {}): typeof fetch {
  const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", ...h } });
  return (async (input: any, init: any = {}) => {
    const url = String(input); const method = init.method ?? "GET"; const body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    w.calls.push(`${method} ${url.replace(/\?.*/, "")}`);
    if (url.startsWith("https://x.supabase.co/rest/v1/")) {
      const [table, qs] = url.slice(30).split("?");
      const p = new URLSearchParams(qs);
      if (table === "channels") return json(w.channels);
      if (table === "publish_log") { w.log.push(body); return new Response(null, { status: 201 }); }
      const id = p.get("id")?.replace("eq.", "");
      if (method === "GET") {
        if (id) return json(w.items.filter((i) => i.id === id));
        if (p.get("channel") === "eq.linkedin_personal") return json(w.items.filter((i) => i.channel === "linkedin_personal"));
        return json(w.items.filter((i) => ["approved", "scheduled"].includes(i.status)));
      }
      if (method === "PATCH") {
        const it = w.items.find((i) => i.id === id)!;
        const statusFilter = p.get("status");
        if (statusFilter && !statusFilter.includes(it.status)) return json([]);
        Object.assign(it, body); return json([{ id }]);
      }
    }
    if (url === VIDEO) return new Response(new Uint8Array(20_000), { status: 200 });
    if (url.includes("/tools/execute/proxy")) {
      const ep: string = body.endpoint;
      if (ep.includes("googleapis.com/upload/youtube")) return json({ status: 200, data: {}, headers: { Location: "https://upload.youtube/session1" } });
      if (ep.endsWith("/media")) return json({ status: 200, data: { id: "C1" }, headers: {} });
      if (ep.endsWith("/C1")) return json({ status: 200, data: { status_code: "FINISHED" }, headers: {} });
      if (ep.endsWith("/media_publish")) return json({ status: 200, data: { id: "M1" }, headers: {} });
      if (ep.endsWith("/M1")) return json({ status: 200, data: { permalink: "https://instagram.com/reel/M1" }, headers: {} });
      if (ep.endsWith("/posts")) return json({ status: 201, data: {}, headers: { "x-restli-id": "urn:li:share:9" } });
      if (ep.includes("initializeUpload")) return json({ status: 200, data: { value: { video: "urn:li:video:V", uploadInstructions: [{ uploadUrl: "https://li.upload/p1", firstByte: 0, lastByte: 19_999 }] } }, headers: {} });
      if (ep.includes("finalizeUpload")) return json({ status: 200, data: {}, headers: {} });
      if (ep.includes("/videos/")) return json({ status: 200, data: { status: "AVAILABLE" }, headers: {} });
    }
    if (url.includes("/tools/execute/FACEBOOK_CREATE_VIDEO_POST")) {
      assert.equal(body.arguments.file_url, VIDEO); return json({ successful: true, data: { id: "F1" } });
    }
    if (url === "https://upload.youtube/session1") return opts.failYouTube ? json({ error: "quota" }, 403) : json({ id: "YT1" });
    if (url === "https://li.upload/p1") return new Response(null, { status: 201, headers: { etag: "e1" } });
    throw new Error(`unexpected call ${method} ${url}`);
  }) as typeof fetch;
}
const world = (): World => ({
  items: [item("youtube"), item("instagram"), item("facebook"), item("linkedin_personal")],
  channels: ["youtube", "instagram", "facebook", "linkedin_personal"].map((p) => ch(p)), log: [], calls: [],
});
const run = (w: World, e: Env, o: { failYouTube?: boolean } = {}) => { const f = mockFetch(w, o); return runOnce(e, new Db(e, f), new Composio(e.composioKey, f), { now: NOW, fetch: f, sleep: async () => {}, log: () => {} }); };

await t("master switch off: no calls at all", async () => { const w = world(); const s = await run(w, env({ enabled: false })); assert.equal(s.checked, 0); assert.equal(w.calls.length, 0); });
await t("dry run: nothing posted, nothing claimed", async () => {
  const w = world(); const s = await run(w, env({ dryRun: true }));
  assert.equal(s.published, 0); assert.ok(w.items.every((i) => i.status === "scheduled"));
  assert.ok(!w.calls.some((c) => c.includes("composio"))); assert.ok(w.log.some((l) => l.outcome === "dry_run"));
});
await t("all channels post; YouTube link fills LinkedIn before it posts", async () => {
  const w = world(); const s = await run(w, env());
  assert.equal(s.published, 4, JSON.stringify(w.items.map((i) => [i.channel, i.status, (i as any).last_error])));
  assert.equal((w.items[0] as any).published_url, "https://youtube.com/shorts/YT1");
  assert.match(w.items[3].body!, /youtube\.com\/shorts\/YT1/);
  assert.equal((w.items[1] as any).published_url, "https://instagram.com/reel/M1");
  assert.equal((w.items[3] as any).platform_post_id, "urn:li:share:9");
});
await t("second run posts nothing again", async () => { const w = world(); await run(w, env()); const s = await run(w, env()); assert.equal(s.published, 0); });
await t("channel switched off is skipped and not logged", async () => {
  const w = world(); w.channels = w.channels.map((c) => ({ ...c, auto_publish: c.platform === "facebook" }));
  const s = await run(w, env()); assert.equal(s.published, 1); assert.equal(w.log.filter((l) => l.outcome === "skipped").length, 0);
});
await t("failure returns item to scheduled, then failed after 3 attempts", async () => {
  const w = world(); w.items = [item("youtube")];
  for (let i = 1; i <= 3; i++) { await run(w, env(), { failYouTube: true }); }
  assert.equal(w.items[0].status, "failed"); assert.equal(w.items[0].publish_attempts, 3);
  assert.equal(w.log.filter((l) => l.outcome === "failed").length, 3);
});

await t("backlog: one post per channel per run", async () => {
  const w = world();
  w.items = [item("youtube", { id: "00000000-0000-0000-0000-0000000000b1", scheduled_at: "2026-12-26T14:00:00Z", plan_day: 1 }), item("youtube", { id: "00000000-0000-0000-0000-0000000000b2", scheduled_at: "2026-12-27T13:00:00Z", plan_day: 2 })];
  const s1 = await run(w, env({ staleHours: 30 })); assert.equal(s1.published, 1);
  const s2 = await run(w, env({ staleHours: 30 })); assert.equal(s2.published, 1);
});
console.log(`\n${pass} checks passed.`);
