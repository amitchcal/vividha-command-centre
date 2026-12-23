// End-to-end test of the Sales data flow with an in-memory database, a fake Claude reply and a fake web page.
// Covers: sector ideas, prospect run, duplicates, opt-outs, unconfirmed contacts, rollback, daily cap, one run at a time.
import assert from "node:assert/strict";

process.env.ANTHROPIC_API_KEY = "test-key";
process.env.SUPABASE_URL = "http://x"; process.env.SUPABASE_SERVICE_ROLE_KEY = "x";
const { setDbForTests } = await import("../lib/db.ts");
const store = await import("../lib/salesStore.ts");
const outreach = await import("../lib/salesOutreach.ts");
const { todayIst } = await import("../lib/salesRules.ts");

// ---- minimal in-memory stand-in for the supabase-js calls the store uses ----
const T: Record<string, any[]> = {};
let failNext: string | null = null;
let seq = 0;
const uniq: Record<string, (r: any, rows: any[]) => boolean> = {
  sales_accounts: (r, rows) => rows.some((x) => x.brand_id === r.brand_id && x.name_key === r.name_key && x.city_key === r.city_key),
  sales_outreach_drafts: (r, rows) => ["pending", "approved"].includes(r.status) && rows.some((x) => x.opportunity_id === r.opportunity_id && ["pending", "approved"].includes(x.status)),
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
  in(k: string, v: any[]) { this.f.push((r) => v.includes(r[k])); return this; }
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
      const dflt = this.t === "sales_outreach_drafts" ? { status: "pending" } : this.t === "sales_opportunities" ? { stage: "found" } : {};
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((p) => ({ ...dflt, id: `id${++seq}`, created_at: new Date().toISOString(), ...(this.t === "sales_finder_runs" ? { status: "running" } : {}), started_at: new Date().toISOString(), ...Object.fromEntries(Object.entries(p)) }));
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
import { setResolverForTests } from "../lib/salesAudit.ts";
setResolverForTests(async () => ["93.184.216.34"]); // fake sites resolve to a public address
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
  if (u.startsWith("https://strong.example/robots.txt")) return new Response("User-agent: *\nAllow: /");
  if (u.startsWith("https://strong.example/sitemap.xml")) return new Response("<urlset/>");
  if (u.startsWith("https://strong.example")) return new Response(STRONG_HTML);
  return new Response("", { status: 404 });
}) as typeof fetch;

const STRONG_HTML = `<html lang="en"><head><title>Strong Dental Care Kolkata</title><meta name="description" content="Family dental clinic in Kolkata offering check-ups, braces and implants with evening appointments."><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://strong.example/"><meta property="og:title" content="Strong"><meta property="og:image" content="https://strong.example/a.png"><script type="application/ld+json">{"@type":"Dentist"}</script></head><body><h1>Strong Dental</h1><img src="a.png" alt="Clinic"></body></html>`;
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
  T.sales_accounts.push({ id: "old", brand_id: "consulting", name_key: "dupclinic", city_key: "kolkata", company: "Dup Clinic", city: "Kolkata", domain: "dup.example" });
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

await t("same business can be a lead for two units; duplicates inside one unit and global opt-outs still hold", async () => {
  const book = await store.leadBook();
  const base = { offer: "x", segment_id: null, sector: "Dental clinics", city: "Kolkata", website: "https://twounit.example", source_url: null, source_note: "Directory", captured_on: "2026-12-22", added_by: "csv" as const };
  const mk = (brand_id: string, extra: Record<string, unknown> = {}) => ({ ...base, brand_id, company: "Two Unit Clinic", contact: { name: "", role: "", email: "owner@twounit.example", phone: "+919830000111", verified: false }, ...extra }) as any;
  assert.equal(await book.add(mk("consulting")), "added");
  assert.equal(await book.add(mk("consulting")), "duplicate");
  assert.equal(await book.add(mk("accelpro")), "added");              // other unit: same name, domain, email and phone are fine
  assert.equal(await (await store.leadBook()).add(mk("accelpro")), "duplicate");   // a fresh book agrees (keys come from the database)
  T.sales_suppressions.push({ kind: "email", value: "optout@twounit.example" });
  assert.equal(await (await store.leadBook()).add(mk("affiqube", { company: "Another", website: null, contact: { name: "", role: "", email: "optout@twounit.example", phone: null, verified: false } })), "suppressed");
});

await t("import in bulk: 500 rows go in with a few calls, duplicates and opt-outs are reported", async () => {
  T.sales_suppressions.push({ kind: "phone", value: "+919830000500" });
  let calls = 0;
  const orig = T.sales_accounts;
  const book = await store.leadBook();
  const mk = (i: number) => ({ brand_id: "consulting", offer: "x", segment_id: "seg1", company: `Bulk Clinic ${i}`, sector: "Dental clinics", city: "Kolkata", website: null, source_url: null, source_note: "CSV", captured_on: "2026-12-22", added_by: "csv" as const, contact: { name: "", role: "", email: `bulk${i}@bulk.example`, phone: i === 7 ? "+919830000500" : null, verified: false } });
  const items = Array.from({ length: 500 }, (_, i) => mk(i));
  items[3] = { ...mk(3), company: "Bulk Clinic 2" };                                  // same name as row 2
  const before = orig.length;
  const r = await book.addMany(items);
  void calls;
  const count = (k: string) => r.results.filter((x) => x === k).length;
  assert.deepEqual([r.stopped, count("added"), count("duplicate"), count("suppressed"), count("pending")], [false, 498, 1, 1, 0]);
  assert.equal(T.sales_accounts.length - before, 498);
  assert.equal(T.sales_opportunities.filter((o) => T.sales_accounts.find((a) => a.id === o.account_id && /^Bulk/.test(a.company))).length, 498);
  assert.equal((await (await store.leadBook()).addMany(items)).results.filter((x) => x === "added").length, 0);   // same file again adds nothing
});

await t("import stops cleanly when its time is nearly used and continues on the next import", async () => {
  const book = await store.leadBook();
  const items = Array.from({ length: 250 }, (_, i) => ({ brand_id: "consulting", offer: "x", segment_id: "seg1", company: `Slow Clinic ${i}`, sector: "Dental clinics", city: "Kolkata", website: null, source_url: null, source_note: "CSV", captured_on: "2026-12-22", added_by: "csv" as const, contact: { name: "", role: "", email: null, phone: null, verified: false } }));
  const r = await book.addMany(items, { budgetMs: -1 });            // no time left: nothing is touched
  assert.deepEqual([r.stopped, r.results.every((x) => x === "pending")], [true, true]);
  const first = await book.addMany(items.slice(0, 100), { chunk: 100 });
  assert.equal(first.results.filter((x) => x === "added").length, 100);
  const rest = await (await store.leadBook()).addMany(items);      // import the same file again
  assert.deepEqual([rest.stopped, rest.results.filter((x) => x === "duplicate").length, rest.results.filter((x) => x === "added").length], [false, 100, 150]);
});

await t("a failure while inserting a chunk removes that chunk so the file can be imported again", async () => {
  const book = await store.leadBook();
  const items = Array.from({ length: 3 }, (_, i) => ({ brand_id: "consulting", offer: "x", segment_id: "seg1", company: `Chunk Clinic ${i}`, sector: "Dental clinics", city: "Kolkata", website: null, source_url: null, source_note: "CSV", captured_on: "2026-12-22", added_by: "csv" as const, contact: { name: "", role: "", email: null, phone: `+91983000${1000 + i}`, verified: false } }));
  failNext = "sales_opportunities";
  await assert.rejects(book.addMany(items), /boom/);
  assert.ok(!T.sales_accounts.some((a) => /^Chunk Clinic/.test(a.company)) && !T.sales_contacts.some((c) => /^\+919830001/.test(c.phone ?? "")));
  assert.equal((await (await store.leadBook()).addMany(items)).results.filter((x) => x === "added").length, 3);
});

await t("manual add contact: blocked email, phone or email domain is refused; exact duplicates are skipped", async () => {
  T.sales_suppressions.push({ kind: "domain", value: "blockeddomain.example" }, { kind: "email", value: "no@mail.example" }, { kind: "phone", value: "+919830000222" });
  const acc = T.sales_accounts.find((a) => a.company === "Two Unit Clinic");
  const c = (o: any) => ({ name: "N", role: "R", email: null, phone: null, basis: "Website contact page", ...o });
  assert.equal(await store.addManualContact(acc.id, c({ email: "no@mail.example" })), "suppressed");
  assert.equal(await store.addManualContact(acc.id, c({ phone: "+919830000222" })), "suppressed");
  assert.equal(await store.addManualContact(acc.id, c({ email: "sales@blockeddomain.example" })), "suppressed");
  assert.equal(await store.addManualContact(acc.id, c({ email: "sales@sub.blockeddomain.example" })), "suppressed");
  const n = T.sales_contacts.filter((x) => x.account_id === acc.id).length;
  assert.equal(await store.addManualContact(acc.id, c({ email: "second@twounit.example" })), "added");
  assert.equal(await store.addManualContact(acc.id, c({ email: "second@twounit.example" })), "duplicate");
  assert.equal(await store.addManualContact(acc.id, c({ phone: "+919830000111" })), "duplicate");   // the phone saved at import
  assert.equal(T.sales_contacts.filter((x) => x.account_id === acc.id).length, n + 1);
});

// ---- Phase 2a: lead signals ----
await t("no-website signal: keeps only well-rated businesses with no site and a rating on a retrieved page", async () => {
  T.sales_segments.push({ id: "seg2", brand_id: "affiqube", offer: "Website", sector: "Well-rated, no website", city: "Kolkata", country: "India", ideal: "", status: "active", signal: "no_website" });
  claudeText = '```json\n{"businesses":[' + [
    { company: "No Site Salon", source_url: "https://nophone.example/", evidence: "Listing only", need: 1, phone: "9830000301", rating: 4.6, review_count: 85, review_source: "https://nophone.example/" },
    { company: "Has Site Salon", website: "https://good.example", source_url: "https://good.example/contact", need: 1, rating: 4.8, review_count: 90, review_source: "https://good.example/contact" },
    { company: "No Rating Salon", source_url: "https://dup.example/", need: 1 },
    { company: "Unseen Rating Salon", source_url: "https://dup.example/", need: 1, rating: 4.9, review_count: 200, review_source: "https://never-seen.example/" },
  ].map((x) => JSON.stringify(x)).join(",") + "]}\n```";
  const r: any = await store.startRun("seg2", 5);
  await store.executeRun(r.runId);
  const run = T.sales_finder_runs.find((x) => x.id === r.runId);
  assert.deepEqual([run.status, run.added, run.rejected.length], ["done", 1, 3]);
  const a = T.sales_accounts.find((x) => x.company === "No Site Salon");
  assert.deepEqual([a.rating, a.review_count, a.site_score], [4.6, 85, null]);
  assert.equal(T.sales_opportunities.find((o) => o.account_id === a.id).score >= 45, true);   // need 3 counts for 45 points
});

await t("weak-search signal: a thin site is kept with its score, a well set-up site is left out", async () => {
  T.sales_segments.push({ id: "seg3", brand_id: "accelpro", offer: "Search set-up", sector: "Weak site", city: "Kolkata", country: "India", ideal: "", status: "active", signal: "weak_seo" });
  claudeText = '```json\n{"businesses":[' + [
    { company: "Thin Site Clinic", website: "https://good.example", source_url: "https://good.example/contact", need: 1 },
    { company: "Strong Site Clinic", website: "https://strong.example", source_url: "https://dup.example/", need: 1 },
    { company: "No Site Clinic", source_url: "https://nophone.example/", need: 1 },
  ].map((x) => JSON.stringify(x)).join(",") + "]}\n```";
  const r: any = await store.startRun("seg3", 5);
  await store.executeRun(r.runId);
  const run = T.sales_finder_runs.find((x) => x.id === r.runId);
  assert.deepEqual([run.status, run.added, run.rejected.length], ["done", 1, 2]);
  const a = T.sales_accounts.find((x) => x.company === "Thin Site Clinic");
  assert.equal(a.site_score < 50, true);
  assert.ok(a.site_audit.issues.length > 3);
  assert.ok(run.rejected.some((x: any) => /already well set up \(score 100\)/.test(x.why)));
});

// ---- Phase 2: outreach drafts (nothing is sent) ----
const GOOD = '```json\n{"subject":"quick note on bookings","body":"Hello Dr Good, I run a small consultancy in Kolkata and noticed your clinic has no online booking. We set up a simple page with a WhatsApp booking button for clinics like yours, usually in a week. Would it help to see a one-page example for a clinic near you?"}\n```';
const oppOf = (company: string) => T.sales_opportunities.find((o) => o.account_id === T.sales_accounts.find((a) => a.company === company).id);
const today = todayIst();

await t("a first draft is written, passes the checks and waits; a second one is refused while it waits", async () => {
  claudeText = GOOD;
  const o = oppOf("Good Dental Care");
  const r: any = await outreach.draftOutreach(o.id);
  assert.ok(r.id, JSON.stringify(r));
  const d = T.sales_outreach_drafts[0];
  assert.deepEqual([d.status, d.step, d.to_email], ["pending", 1, "hello@good.example"]);
  assert.match((await outreach.draftOutreach(o.id) as any).error, /already waiting/);
});

await t("a draft that breaks the writing rules is retried once, then refused", async () => {
  claudeText = '```json\n{"subject":"Great offer!","body":"I hope this email finds you well. Visit www.example.com now!"}\n```';
  const o = oppOf("No Phone Clinic");
  T.sales_contacts.push({ id: "cn", account_id: o.account_id, name: "", role: "", email: "front@nophone.example", phone: null });
  const r: any = await outreach.draftOutreach(o.id);
  assert.match(r.error, /did not pass the writing checks/);
  assert.equal(T.sales_outreach_drafts.length, 1);
});

await t("approve, then mark sent by hand: lead becomes Contacted and the next email falls due in 3 days", async () => {
  const d = T.sales_outreach_drafts[0];
  assert.equal(await outreach.decideDraft(d.id, true), "approved");
  assert.equal(await outreach.decideDraft(d.id, true), "not_pending");
  const r: any = await outreach.markSent(d.id);
  const o = oppOf("Good Dental Care");
  assert.deepEqual([o.stage, r.next === o.next_action_on], ["contacted", true]);
  assert.ok(o.next_action_on > today);
  assert.ok(T.sales_activities.some((a) => a.kind === "email" && /Email 1 of 3/.test(a.note)));
  assert.match(((await outreach.draftOutreach(o.id)) as any).error, /next email is due/);      // follow-up not due yet
});

await t("the follow-up is a new draft once it is due; it is blocked after a reply or when all three are sent", async () => {
  const o = oppOf("Good Dental Care");
  o.next_action_on = today;
  claudeText = GOOD.replace("quick note on bookings", "online booking idea").replace("Hello Dr Good, I run", "Dr Good, I run");
  assert.ok((await outreach.draftOutreach(o.id) as any).id);
  const d2 = T.sales_outreach_drafts.find((d) => d.step === 2);
  assert.equal(d2.status, "pending");
  await outreach.decideDraft(d2.id, true); await outreach.markSent(d2.id);
  o.next_action_on = today;
  claudeText = '```json\n{"subject":"last note","body":"Dr Good, this is my last email so I will not fill your inbox again. If online booking ever becomes a priority for the clinic, reply here and I will pick it up, and if someone else handles this, a name would help a lot."}\n```';
  assert.ok((await outreach.draftOutreach(o.id) as any).id);
  const d3 = T.sales_outreach_drafts.find((d) => d.step === 3);
  await outreach.decideDraft(d3.id, true); await outreach.markSent(d3.id);
  assert.match(((await outreach.draftOutreach(o.id)) as any).error, /All three emails/);
  const o2 = oppOf("Fresh Clinic"); o2.stage = "replied";
  assert.match(((await outreach.draftOutreach(o2.id)) as any).error, /replied or is closed/);
});

await t("opt-out: no draft for a blocked business; an approved draft cannot be marked sent after an opt-out", async () => {
  claudeText = GOOD;
  const o = oppOf("Slow Clinic 5");
  assert.match(((await outreach.draftOutreach(o.id)) as any).error, /No email address/);
  const o3 = oppOf("Two Unit Clinic");   // has owner@twounit.example (consulting) and a suppressed company domain below
  const r: any = await outreach.draftOutreach(o3.id);
  assert.ok(r.id, JSON.stringify(r));
  const d = T.sales_outreach_drafts.find((x) => x.id === r.id);
  await outreach.decideDraft(d.id, true);
  T.sales_suppressions.push({ kind: "email", value: "owner@twounit.example" });
  assert.match(((await outreach.markSent(d.id)) as any).error, /do-not-contact/);
  assert.equal(d.status, "approved");
});

await t("a draft for a business that opts out before approval is rejected on approve", async () => {
  claudeText = GOOD;
  const o = oppOf("Fresh Clinic"); o.stage = "found";
  T.sales_contacts.push({ id: "cn2", account_id: o.account_id, name: "", role: "", email: "fresh@fresh.example", phone: null });
  const r: any = await outreach.draftOutreach(o.id);
  assert.ok(r.id, JSON.stringify(r));
  T.sales_suppressions.push({ kind: "email", value: "fresh@fresh.example" });
  assert.equal(await outreach.decideDraft(r.id, true), "suppressed");
  assert.equal(T.sales_outreach_drafts.find((d) => d.id === r.id).status, "rejected");
});

await t("daily draft limit stops new drafts", async () => {
  const before = T.sales_outreach_drafts.length;
  for (let i = before; i < outreach.MAX_DRAFTS_PER_DAY; i++) T.sales_outreach_drafts.push({ id: `fill${i}`, opportunity_id: `x${i}`, status: "rejected", created_at: new Date().toISOString(), step: 1 });
  const o = oppOf("Thin Site Clinic");
  T.sales_contacts.push({ id: "cn3", account_id: o.account_id, name: "", role: "", email: "thin@good.example", phone: null });
  assert.match(((await outreach.draftOutreach(o.id)) as any).error, /Daily limit/);
});

globalThis.fetch = realFetch;
console.log(`\n${pass} checks passed.`);
