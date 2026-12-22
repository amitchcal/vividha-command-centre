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
