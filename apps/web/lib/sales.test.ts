// Sales phase 1: rules and finder checks, no network or database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOverdue, isSuppressed, isoDate, nameKey, normEmail, normPhone, parseCsv, readCsvLeads, scoreLead, suppressionValue } from "./salesRules.ts";
import { buildPrompt, checkProspects, plainError, readJson, searchWithClaude, seenOnPage, testWebSearch, WEB_SEARCH_FIX } from "./salesFinder.ts";

test("names, phones and emails normalise", () => {
  assert.equal(nameKey("The Smile Dental Pvt. Ltd."), nameKey("Smile Dental"));
  assert.notEqual(nameKey("स्माइल क्लिनिक"), nameKey("आरोग्य क्लिनिक"));
  for (const p of ["98300 12345", "098300-12345", "+91 98300 12345", "0091 9830012345"]) assert.equal(normPhone(p), "+919830012345");
  assert.equal(normPhone("12345"), null);
  assert.equal(normEmail(" Info@Example.IN "), "info@example.in");
  assert.equal(normEmail("info at example.in"), null);
});

test("opt-out matches email, phone, domain and company, but never a free-mail domain", () => {
  const p = { company: "Smile Dental Ltd", website: "https://www.smile.in", emails: ["a@smile.in"], phones: ["9830012345"] };
  for (const [kind, v] of [["email", "A@smile.in"], ["phone", "098300 12345"], ["domain", "www.smile.in"], ["company", "smile dental"]]) {
    assert.ok(isSuppressed(p, [{ kind: kind as never, value: suppressionValue(kind, v)! }]), kind);
  }
  assert.equal(isSuppressed(p, [{ kind: "email", value: "b@smile.in" }]), false);
  assert.equal(suppressionValue("domain", "someone@gmail.com"), null);
});

test("score adds only the signals present", () => {
  assert.equal(scoreLead({}).score, 0);
  assert.equal(scoreLead({ need: 9, email: true, phone: true, person: true, verified: true }).score, 100);
  assert.deepEqual(scoreLead({ need: 1, phone: true }), { score: 30, reasons: ["+15 need for the offer 1/3", "+15 business phone"] });
});

test("CSV: quotes, required source and date", () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\n'), [["a", "b"], ["x, y", 'say "hi"\nthere']]);
  const r = readCsvLeads("Company,Source,Date,Phone\nA,https://a.in,21/12/2026,1\nB,,2026-12-21,\nC,x,31/02/2026,\n");
  assert.deepEqual(r.rows.map((x) => [x.company, x.date]), [["A", "2026-12-21"]]);
  assert.equal(r.problems.length, 2);
  assert.match(readCsvLeads("company,email\nA,a@b.in").problems[0], /source, date/);
  assert.equal(isoDate("12-13-2026"), null);
});

test("overdue ignores closed stages", () => {
  assert.ok(isOverdue("2026-12-20", "contacted", "2026-12-21"));
  assert.equal(isOverdue("2026-12-21", "contacted", "2026-12-21"), false);
  assert.equal(isOverdue("2026-12-01", "lost", "2026-12-21"), false);
});

test("finder keeps only businesses with a retrieved, allowed source", () => {
  const reply = 'Here.\n```json\n{"businesses":[{"company":"A Dental","source_url":"https://a.in/contact/","need":2,"phone":"9830012345","website":"https://a.in"},{"company":"Made Up","source_url":"https://nowhere.in"},{"company":"B","source_url":"https://www.linkedin.com/company/b"},{"company":"a dental","source_url":"https://a.in/contact"}]}\n```';
  const { ok, rejected } = checkProspects(readJson(reply), ["https://www.a.in/contact", "https://www.linkedin.com/company/b"], 10);
  assert.deepEqual(ok.map((x) => [x.company, x.phone, x.need]), [["A Dental", "+919830012345", 2]]);
  assert.deepEqual(rejected.map((x) => x.why), ["source link was not among the pages searched", "source site does not allow collection", "repeated in the same reply"]);
  assert.throws(() => readJson("no list here"));
  assert.match(buildPrompt({ offer: "Website", sector: "Dental", city: "Pune", country: "India", ideal: "", count: 5, exclude: ["X"] }).user, /do not repeat: X/);
});

test("contact is confirmed only when it is on the page", async () => {
  const f = (async () => new Response("<a>Call +91 98300-12345</a> info@a.in")) as typeof fetch;
  assert.deepEqual(await seenOnPage({ source_url: "https://a.in", website: null, email: "info@a.in", phone: "+919830012345" }, f), { email: true, phone: true });
  assert.deepEqual(await seenOnPage({ source_url: "https://a.in", website: null, email: "x@a.in", phone: "+919999999999" }, f), { email: false, phone: false });
  assert.deepEqual(await seenOnPage({ source_url: "http://127.0.0.1/x", website: null, email: "info@a.in", phone: null }, f), { email: false, phone: false });
});

test("web search resumes a paused turn and reports API errors", async () => {
  let n = 0;
  const f = (async () => new Response(JSON.stringify(++n === 1
    ? { stop_reason: "pause_turn", content: [{ type: "web_search_tool_result", content: [{ url: "https://a.in" }] }], usage: { server_tool_use: { web_search_requests: 2 } } }
    : { stop_reason: "end_turn", content: [{ type: "text", text: "done" }], usage: { server_tool_use: { web_search_requests: 1 } } }))) as typeof fetch;
  assert.deepEqual(await searchWithClaude({ key: "k", model: "m", system: "s", user: "u" }, f), { text: "done", urls: ["https://a.in"], searches: 3 });
  const bad = (async () => new Response(JSON.stringify({ error: { message: "nope" } }), { status: 401 })) as typeof fetch;
  await assert.rejects(searchWithClaude({ key: "k", model: "m", system: "s", user: "u" }, bad), /401: nope/);
});

test("sector suggestions keep only retrieved sources and drop repeats", async () => {
  const { buildSectorPrompt, checkSectors } = await import("./salesFinder.ts");
  const raw = readJson('```json\n{"sectors":[{"sector":"Dental clinics","reason":"many small clinics","source_url":"https://a.in/x"},{"sector":"dental clinics","source_url":"https://a.in/x"},{"sector":"Gyms","source_url":"https://nope.in"},{"sector":"Salons","source_url":"https://facebook.com/s"}]}\n```', "sectors");
  assert.deepEqual(checkSectors(raw, ["https://a.in/x", "https://facebook.com/s"]).map((x) => x.sector), ["Dental clinics"]);
  assert.match(buildSectorPrompt({ offer: "Site", city: "Pune", country: "India", have: ["Gyms"] }).user, /do not repeat: Gyms/);
});

test("web search check says on, off or unusable, and a failed run shows the plain fix", async () => {
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  assert.deepEqual(await testWebSearch({ key: "k", model: "m" }, reply(200, { content: [{ type: "web_search_tool_result", content: [{ url: "https://a.in" }] }, { type: "text", text: "ok" }] })), { ok: true });
  const off = await testWebSearch({ key: "k", model: "m" }, reply(400, { error: { message: "The web search tool is not enabled for your organization" } }));
  assert.deepEqual(off, { ok: false, message: WEB_SEARCH_FIX });
  assert.match(WEB_SEARCH_FIX, /Turn on web search in Anthropic Console → Settings/);
  const none = await testWebSearch({ key: "k", model: "m" }, reply(200, { content: [{ type: "text", text: "ok" }] }));
  assert.equal(none.ok, false);
  assert.match((await testWebSearch({ key: "bad", model: "m" }, reply(401, { error: { message: "invalid x-api-key" } }))).ok === false ? "401 key" : "", /key/);
  // A run that hits the same problem fails with the plain message, not the raw API error.
  await assert.rejects(searchWithClaude({ key: "k", model: "m", system: "s", user: "u" }, reply(400, { error: { message: "web_search tool is not enabled" } })), (e: Error) => e.message === WEB_SEARCH_FIX);
  await assert.rejects(searchWithClaude({ key: "k", model: "m", system: "s", user: "u" }, reply(200, { content: [{ type: "text", text: "x" }], stop_reason: "end_turn" })), /web search may be off/);
  assert.equal(plainError("Claude API 400: The web search tool is not enabled"), WEB_SEARCH_FIX);
  assert.equal(plainError("Claude API 500: oops"), "Claude API 500: oops");
});

// ---- Phase 2: signals, site check, outreach rules ----
import { auditHtml } from "./salesAudit.ts";
import { checkDraft, fullText } from "./salesWriting.ts";
import { needFromSignal } from "./salesRules.ts";

const GOOD_PAGE = `<html lang="en"><head><title>Dental Care Kolkata</title><meta name="description" content="Family dental clinic in Kolkata offering check-ups, braces and implants with evening appointments."><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://a.example/"><meta property="og:title" content="x"><meta property="og:image" content="y"><script type="application/ld+json">{"@type":"Dentist"}</script></head><body><h1>Dental</h1><img src="a" alt="a"></body></html>`;

test("site check: a well set-up page scores 100, an empty one scores low and lists what is missing", () => {
  assert.equal(auditHtml(GOOD_PAGE, "https://a.example/", { robotsBlocksAll: false, hasSitemap: true }).score, 100);
  const bad = auditHtml("<html><body><p>hi</p><img src=a.png></body></html>", "http://a.example/", { robotsBlocksAll: true, hasSitemap: false });
  assert.ok(bad.score <= 15);
  assert.ok(bad.issues.some((i) => /https/.test(i)) && bad.issues.some((i) => /sitemap/.test(i)) && bad.issues.some((i) => /robots/.test(i)));
});

test("need from signals is set by facts we hold, not by the searcher", () => {
  const x = { need: 0, hasSite: false, rating: 4.6, reviews: 85, siteScore: null };
  assert.equal(needFromSignal("no_website", x), 3);
  assert.equal(needFromSignal("no_website", { ...x, reviews: 12 }), 2);
  assert.equal(needFromSignal("no_website", { ...x, hasSite: true }), 0);
  assert.equal(needFromSignal("weak_seo", { ...x, hasSite: true, siteScore: 40 }), 3);
  assert.equal(needFromSignal("weak_seo", { ...x, hasSite: true, siteScore: 65 }), 2);
  assert.equal(needFromSignal("weak_seo", { ...x, hasSite: true, siteScore: 90 }), 0);
  assert.equal(needFromSignal("any", { ...x, need: 2 }), 2);
});

test("a rating only counts when its page was retrieved and is not Google Maps or a social site", () => {
  const raw = [{ company: "A", source_url: "https://p.example/a", rating: 4.5, review_count: 50, review_source: "https://p.example/a" },
    { company: "B", source_url: "https://p.example/a", rating: 4.5, review_count: 50, review_source: "https://www.google.com/maps/place/x" },
    { company: "C", source_url: "https://p.example/a", rating: 9, review_count: 50, review_source: "https://p.example/a" }];
  const r = checkProspects(raw, ["https://p.example/a"], 10, "no_website");
  assert.deepEqual(r.ok.map((x) => x.company), ["A"]);
  assert.equal(r.rejected.length, 2);
});

const MAIL = (s: string, b: string) => JSON.stringify({ subject: s, body: b });
const BODY = "Hello, I run a small consultancy in Kolkata and noticed your clinic has no online booking. We set up a simple page with a WhatsApp booking button, usually in a week. Would it help to see a one-page example for a clinic near you?";

test("outreach writing rules: a plain short email passes; links, hype, placeholders and no question are refused", () => {
  assert.equal(checkDraft(MAIL("quick note", BODY), 1).ok, true);
  for (const bad of [
    MAIL("quick note", BODY + " See www.example.com"), MAIL("Great Offer!", BODY), MAIL("quick note", "I hope this email finds you well. " + BODY),
    MAIL("quick note", BODY.replace("Hello", "Hello [Name]")), MAIL("quick note", "Too short?"), MAIL("quick note", BODY.replace("?", ".")),
    MAIL("re: quick note", BODY), "not json",
  ]) assert.equal(checkDraft(bad, 1).ok, false, bad);
  assert.equal(checkDraft(MAIL("last note", BODY.replace("?", ".")), 3).ok, true);   // the last email needs no question
});

test("the signature and opt-out line are added after the body, not written by the model", () => {
  const t = fullText("Body.", "AccelSmith");
  assert.match(t, /^Body\.\n\n--\nAmit Chakraborty, AccelSmith\nVividha Enterprise Private Limited, Kolkata, India\nNot interested\? Reply "stop"/);
});

// ---- Site check safety: redirects and private addresses ----
import { auditSite, isPrivateIp } from "./salesAudit.ts";

const PUBLIC = async () => ["93.184.216.34"];
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

test("private, loopback, link-local and CGNAT addresses are refused, public ones are not", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fc00::1", "fd12::1", "fe80::1", "::ffff:127.0.0.1"])
    assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["93.184.216.34", "172.32.0.1", "100.128.0.1", "8.8.8.8", "2606:4700::1111"]) assert.equal(isPrivateIp(ip), false, ip);
});

test("site check refuses a redirect to 127.0.0.1 and never requests it", async () => {
  const seen: string[] = [];
  const f = (async (u: string) => { seen.push(String(u)); return String(u).startsWith("http://127.0.0.1") ? new Response("secret") : redirect("http://127.0.0.1/admin"); }) as unknown as typeof fetch;
  const r = await auditSite("https://clinic.example/", f, PUBLIC);
  assert.deepEqual(r, { error: "not a public web address" });
  assert.deepEqual(seen, ["https://clinic.example/"]);
});

test("site check refuses a hostname that resolves to a private address, also when reached by redirect", async () => {
  let calls = 0;
  const f = (async () => { calls++; return new Response("x"); }) as unknown as typeof fetch;
  assert.deepEqual(await auditSite("https://internal.example/", f, async () => ["10.0.0.5"]), { error: "not a public web address" });
  assert.deepEqual(await auditSite("https://mixed.example/", f, async () => ["93.184.216.34", "192.168.0.9"]), { error: "not a public web address" });
  assert.equal(calls, 0);
  const res = async (h: string) => (h === "evil.example" ? ["169.254.169.254"] : ["93.184.216.34"]);
  const seen: string[] = [];
  const g = (async (u: string) => { seen.push(String(u)); return redirect("https://evil.example/meta"); }) as unknown as typeof fetch;
  assert.deepEqual(await auditSite("https://ok.example/", g, res), { error: "not a public web address" });
  assert.deepEqual(seen, ["https://ok.example/"]);
});

test("site check follows at most 3 redirects, each one checked", async () => {
  let n = 0;
  const loop = (async () => { n++; return redirect(`https://h${n}.example/`); }) as unknown as typeof fetch;
  assert.deepEqual(await auditSite("https://start.example/", loop, PUBLIC), { error: "too many redirects" });
  assert.equal(n, 4);   // the first request plus 3 redirects
  const ok = (async (u: string) => (String(u) === "https://a.example/" ? redirect("https://b.example/") : new Response(GOOD_PAGE))) as unknown as typeof fetch;
  const r = await auditSite("https://a.example/", ok, PUBLIC);
  assert.ok("score" in r);
});

import { buildDraftPrompt, sourceName } from "./salesWriting.ts";
test("a rating in the prompt is named with its source, and the word range is 40 to 110", () => {
  const f = { company: "A", city: "Kolkata", sector: "", offer: "Website", evidence: "", signal: "no_website", rating: 4.5, review_count: 80, review_source: "https://www.justdial.com/Kolkata/a", site_score: null, site_issues: [], contact_name: "", contact_role: "", sender_unit: "AccelSmith", earlier_subjects: [] };
  assert.equal(sourceName(f.review_source), "Justdial");
  const u = buildDraftPrompt(f, 1).user;
  assert.match(u, /rated 4\.5 from 80 ratings on Justdial/);
  assert.match(u, /never call it a Google review/);
  const body = (n: number) => JSON.stringify({ subject: "quick note", body: Array(n).fill("word").join(" ").replace(/word$/, "word?") });
  assert.equal(checkDraft(body(39), 1).ok, false);
  assert.equal(checkDraft(body(40), 1).ok, true);
  assert.equal(checkDraft(body(110), 1).ok, true);
  assert.equal(checkDraft(body(111), 1).ok, false);
});
