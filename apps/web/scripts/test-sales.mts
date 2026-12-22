// End-to-end test of the Sales data flow with an in-memory database, a fake Claude reply and a fake web page.
// Covers: sector ideas, prospect run, duplicates, opt-outs, unconfirmed contacts, rollback, daily cap, one run at a time.
import assert from "node:assert/strict";

process.env.ANTHROPIC_API_KEY = "test-key";
process.env.SUPABASE_URL = "http://x"; process.env.SUPABASE_SERVICE_ROLE_KEY = "x";
const { setDbForTests } = await import("../lib/db.ts");
const store = await import("../lib/salesStore.ts");

// ---- minimal in-memory stand-in for the supabase-js calls the store uses ----
const T: Record<string, any[]> = {};
let failNext: string | null = null;
let seq = 0;
const uniq: Record<string, (r: any, rows: any[]) => boolean> = {
  sales_accounts: (r, rows) => rows.some((x) => x.name_key === r.name_key && x.city_key === r.city_key),
  sales_finder_runs: (r, rows) => r.status === "running" && rows.some((x) => x.segment_id === r.segment_id && x.status === "running"),
};
class Q {
  f: ((r: any) => boolean)[] = []; op = "select"; payload: any; one = false; opts: any = {}; ret = false; lim = Infinity; from = 0;
  constructor(public t: string) { T[t] ??= []; }
  select(_c?: string, o?: any) { this.opts = o ?? this.opts; this.ret = this.op !== "select"; return this; }
  insert(p: any) { this.op = "insert"; this.payload = p; return this; }
  update(p: any) { this.op = "update"; this.payload = p; return this; }
  delete() { this.op = "delete"; return this; }
  eq(k: string, v: any) { this.f.push((r) => r[k] === v); return this; }
  lt(k: string, v: any) { this.f.push((r) => r[k] < v); return this; }
  gte(k: string, v: any) { this.f.push((r) => r[k] >= v); return this; }
  ilike(k: string, v: string) { this.f.push((r) => String(r[k]).toLowerCase() === v.toLowerCase()); return this; }
  order() { return this; }
  range(a: number, b: number) { this.from = a; this.lim = b - a + 1; return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.one = true; return this; }
  then(res: any, rej: any) { return Promise.resolve(this.run()).then(res, rej); }
  run() {
    const rows = T[this.t];
    if (failNext === this.t && this.op === "insert") { failNext = null; return { data: null, error: { message: "boom", code: "XX" } }; }
    if (this.op === "insert") {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((p) => ({ id: `id${++seq}`, created_at: new Date().toISOString(), status: this.t === "sales_finder_runs" ? "running" : undefined, started_at: new Date().toISOString(), ...Object.fromEntries(Object.entries(p)) }));
      for (const r of list) { if (uniq[this.t]?.(r, rows)) return { data: null, error: { message: "dup", code: "23505" } }; rows.push(r); }
      return { data: this.ret ? (this.one ? list[0] : list) : null, error: null };
    }
    const hit = rows.filter((r) => this.f.every((g) => g(r)));
    if (this.op === "update") { hit.forEach((r) => Object.assign(r, this.payload)); return { data: this.ret ? hit : null, error: null }; }
    if (this.op === "delete") {
      T[this.t] = rows.filter((r) => !hit.includes(r));
      if (this.t === "sales_accounts") for (const c of ["sales_contacts", "sales_opportunities", "sales_activities"]) T[c] = (T[c] ?? []).filter((r) => !hit.some((a) => a.id === r.account_id));
      return { data: this.one ? hit[0] ?? null : hit, error: null };
    }
    const page = hit.slice(this.from, this.from + this.lim);
    return { data: this.one ? page[0] ?? null : page, count: hit.length, error: null };
  }
}
setDbForTests({ from: (t: string) => new Q(t) });

// ---- fake Claude (web search) and fake business pages ----
let claudeText = "";
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any) => {
  const u = String(url);
  if (u.includes("api.anthropic.com")) {
    return new Response(JSON.stringify({ stop_reason: "end_turn", usage: { server_tool_use: { web_search_requests: 3 } }, content: [
      { type: "web_search_tool_result", content: [{ url: "https://good.example/contact" }, { url: "https://dup.example/" }, { url: "https://blocked.example/" }, { url: "https://nophone.example/" }] },
      { type: "text", text: claudeText }] }));
  }
  if (u.startsWith("https://good.example")) return new Response("<p>Call us: +91 98300-00001 or mail hello@good.example</p>");
  if (u.startsWith("https://nophone.example")) return new Response("<p>Welcome</p>");
  return new Response("", { status: 404 });
}) as typeof fetch;

let pass = 0;
const t = async (n: string, f: () => unknown) => { await f(); console.log(`ok ${++pass} ${n}`); };

const seg = { id: "seg1", brand_id: "consulting", offer: "Quick website", sector: "Dental clinics", city: "Kolkata", country: "India", ideal: "", status: "active" };
T.sales_segments = [seg]; T.sales_accounts = []; T.sales_contacts = []; T.sales_opportunities = []; T.sales_activities = [];

await t("sector suggestions are stored, filtered by source, and not repeated within 10 minutes", async () => {
  claudeText = '```json\n{"sectors":[{"sector":"Dental clinics","reason":"r","source_url":"https://good.example/contact"},{"sector":"Made up","reason":"r","source_url":"https://never-seen.example"}]}\n```';
  assert.deepEqual(await store.suggestSectors("consulting", "Quick website", "Kolkata", "India"), { added: 1 });
  assert.equal(T.sales_sector_ideas.length, 1);
  const again = await store.suggestSectors("consulting", "quick website", "kolkata", "India");
  assert.ok("error" in again);
});

await t("first run: good lead added and confirmed; duplicate, blocked and unsourced leads are not", async () => {
  T.sales_accounts.push({ id: "old", name_key: "dupclinic", city_key: "kolkata", company: "Dup Clinic", city: "Kolkata", domain: "dup.example" });
  T.sales_suppressions = [{ kind: "company", value: "blockedclinic" }];
  claudeText = '```json\n{"businesses":[' + [
    { company: "Good Dental Care", website: "https://good.example", source_url: "https://good.example/contact", evidence: "No online booking seen", need: 3, contact_name: "Dr Good", email: "hello@good.example", phone: "98300 00001" },
    { company: "Dup Clinic Pvt Ltd", website: "https://dup.example", source_url: "https://dup.example/", need: 2 },
    { company: "Blocked Clinic", source_url: "https://blocked.example/", need: 2, phone: "9830000009" },
    { company: "No Phone Clinic", source_url: "https://nophone.example/", need: 1, phone: "9830000003" },
    { company: "Invented Clinic", source_url: "https://invented.example/", need: 3 },
  ].map((x) => JSON.stringify(x)).join(",") + "]}\n```";
  const r = await store.startRun("seg1", 5);
  assert.ok("runId" in r);
  assert.deepEqual(await store.startRun("seg1", 5), { error: "A search for this sector and city is already running." });
  await store.executeRun((r as any).runId);
  const run = T.sales_finder_runs[0];
  assert.equal(run.status, "done");
  assert.deepEqual([run.found, run.added, run.duplicates, run.suppressed, run.rejected.length, run.searches], [5, 2, 1, 1, 1, 3]);
  const good = T.sales_accounts.find((a) => a.company === "Good Dental Care");
  assert.equal(good.source_url, "https://good.example/contact");
  assert.equal(T.sales_contacts.find((c) => c.account_id === good.id).verified, true);
  assert.equal(T.sales_contacts.find((c) => c.account_id === T.sales_accounts.find((a) => a.company === "No Phone Clinic").id).verified, false);
  assert.equal(T.sales_opportunities.find((o) => o.account_id === good.id).score, 100);
  assert.ok(T.sales_activities.some((a) => a.account_id === good.id && a.actor === "AG-17"));
  assert.ok(!T.sales_accounts.some((a) => /Blocked|Invented/.test(a.company)));
});

await t("second run on the same results adds nothing new", async () => {
  const r: any = await store.startRun("seg1", 5);
  await store.executeRun(r.runId);
  const run = T.sales_finder_runs[1];
  assert.deepEqual([run.status, run.added, run.duplicates], ["done", 0, 3]);
});

await t("import path: same email or phone is a duplicate, a blocked phone is refused", async () => {
  T.sales_suppressions.push({ kind: "phone", value: "+919830000055" });
  const book = await store.leadBook();
  const base = { brand_id: "consulting", offer: "Quick website", segment_id: "seg1", sector: "Dental clinics", city: "Kolkata", website: null, source_url: null, source_note: "Directory", captured_on: "2026-12-22", added_by: "csv" as const };
  assert.equal(await book.add({ ...base, company: "Other Name", contact: { name: "", role: "", email: "hello@good.example", phone: null, verified: false } }), "duplicate");
  assert.equal(await book.add({ ...base, company: "Fresh Clinic", contact: { name: "", role: "", email: null, phone: "+919830000077", verified: false } }), "added");
  assert.equal(await book.add({ ...base, company: "Fresh Clinic", contact: { name: "", role: "", email: null, phone: null, verified: false } }), "duplicate");
  assert.equal(await book.add({ ...base, company: "Asked Clinic", contact: { name: "", role: "", email: null, phone: "9830000055", verified: false } }), "suppressed");
});

await t("a failure half way removes the business so it can be added again", async () => {
  const book = await store.leadBook();
  const x = { brand_id: "consulting", offer: "Quick website", segment_id: "seg1", company: "Retry Clinic", sector: "Dental clinics", city: "Kolkata", website: null, source_url: null, source_note: "Directory", captured_on: "2026-12-22", added_by: "csv" as const, contact: { name: "", role: "", email: null, phone: "+919830000088", verified: false } };
  failNext = "sales_opportunities";
  await assert.rejects(book.add(x), /boom/);
  assert.ok(!T.sales_accounts.some((a) => a.company === "Retry Clinic") && !T.sales_contacts.some((c) => c.phone === "+919830000088"));
  assert.equal(await (await store.leadBook()).add(x), "added");
});

await t("daily cap stops further searches; a failed search is recorded", async () => {
  T.sales_finder_runs = [];
  for (let i = 0; i < store.MAX_RUNS_PER_DAY; i++) T.sales_finder_runs.push({ id: `r${i}`, segment_id: "seg1", status: "done", started_at: new Date().toISOString() });
  assert.match(((await store.startRun("seg1", 5)) as any).error, /Daily limit/);
  T.sales_finder_runs = [];
  const r: any = await store.startRun("seg1", 5);
  claudeText = "I could not find anything.";
  await store.executeRun(r.runId);
  assert.equal(T.sales_finder_runs[0].status, "error");
  assert.match(T.sales_finder_runs[0].error, /readable list/);
});

globalThis.fetch = realFetch;
console.log(`\n${pass} checks passed.`);
