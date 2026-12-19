/**
 * Offline end-to-end test: runs all three stages against fixture data.
 * No Anthropic or third-party network calls are possible: fetch is blocked for anything but 127.0.0.1.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { runStages } from "../src/agents/pipeline";
import { createApp } from "../src/server/app";
import { loadConfig } from "../src/lib/config";
import type { Connector } from "../src/connectors/types";
import type { Deps } from "../src/lib/deps";
import { loadEnv } from "../src/lib/env";
import type { LLM, Purpose } from "../src/lib/llm";
import { malformed, type LinkChecker } from "../src/lib/linkcheck";
import { McpManager } from "../src/lib/mcp";
import { ROOT } from "../src/lib/paths";
import { UnavailableError } from "../src/lib/types";
import { SECTIONS } from "../src/lib/sections";
import { runTopics } from "../src/agents/topics";
import { dayProblems, dayRows, draftDay, DaySchema, linkedinProblems } from "../src/agents/weekplan";
import { fallbackSubject, subjectProblems } from "../src/lib/subject";
import { fallbackPreheader } from "../src/agents/stage3";

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.hostname !== "127.0.0.1") throw new Error(`Network blocked in test: ${url.href}`);
  return realFetch(input, init);
}) as typeof fetch;

const fx = (...p: string[]) => fs.readFile(path.join(ROOT, "fixtures", ...p), "utf8");

class FixtureLLM implements LLM {
  async complete({ purpose }: { purpose: Purpose }) {
    if (purpose === "themes") return fx("llm", "themes.json");
    if (purpose === "draft") return fx("llm", "draft.md");
    if (purpose === "design") return fx("llm", "design.json");
    if (purpose === "topics") return fx("llm", "topics.json");
    if (purpose === "weekplan") return fx("llm", "weekplan.json");
    throw new Error(`Unexpected LLM purpose in fixture test: ${purpose}`);
  }
  async webSearch(): Promise<never> {
    throw new Error("web search is not available in the fixture test");
  }
}

const fixtureConnector = (name: Connector["name"], title: string, file: string, unavailable?: string): Connector => ({
  name, title, file,
  async research() {
    if (unavailable) throw new UnavailableError(unavailable);
    return fx("research", file);
  },
});

const offlineLinks: LinkChecker = async (urls) => urls.map((url) => ({ url, status: malformed(url) ? "fail" : "ok" }));

const exists = (p: string) => fs.access(p).then(() => true, () => false);
let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  Promise.resolve(fn()).then(() => { passed++; console.log(`  ok  ${name}`); });

async function main() {
  const out = await fs.mkdtemp(path.join(os.tmpdir(), "newsletter-test-"));
  const date = "2026-01-05";
  const env = loadEnv({
    OUTPUT_DIR: out, ADMIN_TOKEN: "test-token-0123456789", HOST: "127.0.0.1", PORT: "39777",
    NEWSLETTER_NAME: "Test Brief", MAIL_FROM: "news@example.org", MAIL_TO: "a@example.org,b@example.org", TEST_MAIL_TO: "me@example.org",
  } as NodeJS.ProcessEnv);
  const config = loadConfig();
  const deps: Deps = {
    env, config, llm: new FixtureLLM(), mcp: new McpManager([]), checkLinks: offlineLinks, now: () => new Date(`${date}T08:00:00Z`),
    connectors: [
      fixtureConnector("web", "Web Research", "web_research.md"),
      fixtureConnector("arxiv", "Top AI Papers (arXiv)", "arxiv_papers.md"),
      fixtureConnector("github", "Trending AI Repositories (GitHub)", "github_repos.md"),
      fixtureConnector("producthunt", "Top AI Products (Product Hunt)", "product_hunt.md"),
      fixtureConnector("x", "Top Posts from AI Voices (X)", "top_tweets.md", "X_BEARER_TOKEN is not set"),
    ],
  };
  const dir = path.join(out, date);
  const logs: string[] = [];
  console.log("Pipeline");
  await runStages([1, 2, 3], deps, date, (m) => logs.push(m));

  await check("all expected output files exist", async () => {
    const files = ["focus_themes.md", "web_research.md", "arxiv_papers.md", "github_repos.md", "product_hunt.md", "top_tweets.md",
      "final_draft.md", "link_report.md", "newsletter.html", "newsletter.txt", "newsletter_meta.json"];
    for (const f of files) assert.ok(await exists(path.join(dir, f)), `missing ${f}`);
  });
  await check("one failing connector does not stop the others", async () => {
    assert.match(await fs.readFile(path.join(dir, "top_tweets.md"), "utf8"), /## UNAVAILABLE: X_BEARER_TOKEN is not set/);
    assert.doesNotMatch(await fs.readFile(path.join(dir, "web_research.md"), "utf8"), /UNAVAILABLE/);
  });
  await check("focus themes list 3-5 traced themes", async () => {
    const themes = await fs.readFile(path.join(dir, "focus_themes.md"), "utf8");
    const n = (themes.match(/^\d+\. \*\*/gm) ?? []).length;
    assert.ok(n >= 3 && n <= 5);
    assert.match(themes, /Source:/);
  });
  await check("draft has the eight sections in order", async () => {
    const draft = await fs.readFile(path.join(dir, "final_draft.md"), "utf8");
    const titles = [...draft.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(titles, [...SECTIONS]);
  });
  await check("top topics: ranked, grounded, no Learning Corner", async () => {
    const topics = await runTopics(deps, date, (m) => logs.push(m));
    assert.deepEqual(topics.map((t) => t.rank), [1, 2, 3, 4]);
    assert.ok(topics.every((t) => !/dropped|must not/i.test(t.title)));
    const saved = JSON.parse(await fs.readFile(path.join(dir, "top_topics.json"), "utf8"));
    assert.equal(saved.topics.length, 4);
  });
  await check("week plan: day drafts valid; LinkedIn only on days 1, 3, 5", async () => {
    const topics = JSON.parse(await fs.readFile(path.join(dir, "top_topics.json"), "utf8")).topics;
    const brand = { id: "vividha", name: "Vividha Enterprise", contactEmail: "info@vividhaenterprise.com" };
    const d1 = await draftDay(deps.llm, brand, topics[0], 1, "newsletter");
    const d2 = await draftDay(deps.llm, brand, topics[1], 2, "newsletter");
    assert.ok(d1.linkedin && d1.linkedin.post.includes("[YouTube link]"));
    assert.equal(d2.linkedin, null);
    const r1 = dayRows("plan-1", brand, topics[0], 1, d1, "2026-12-22T19:30:00+05:30");
    const r2 = dayRows("plan-1", brand, topics[1], 2, d2, "2026-12-23T19:30:00+05:30");
    assert.deepEqual(r1.map((r) => r.channel), ["youtube", "instagram", "facebook", "linkedin_personal"]);
    assert.deepEqual(r2.map((r) => r.channel), ["youtube", "instagram", "facebook"]);
    assert.ok(r1.every((r) => r.status === "needs_approval" && r.week_plan_id === "plan-1" && r.plan_day === 1));
    const m = r1[0].meta as any;
    assert.match(String(m.description), /Made with AI-generated visuals and an AI voice\.[\s\S]*\nContact: info@vividhaenterprise\.com$/);
    assert.equal((String(m.description).match(/Contact:/g) ?? []).length, 1);
    assert.ok(m.anchor_prompt.includes("Save as asset") && m.scenes.every((s: any) => s.visual.includes("@anchor") && s.visual.includes("No text")));
    assert.equal(m.cta, "newsletter");
    assert.equal(r1[0].scheduled_at, "2026-12-22T19:30:00+05:30");
    // PostgREST bulk insert needs every row to have the same keys (first live run, 19 Dec)
    const keys = (r: Record<string, unknown>) => Object.keys(r).sort().join(",");
    assert.ok([...r1, ...r2].every((r) => keys(r) === keys(r1[0])), "all rows must share keys");
  });
  await check("week plan: rule checks catch hype, bad lengths and missing link lines", async () => {
    const good = DaySchema.parse(JSON.parse(await fs.readFile(path.join(ROOT, "fixtures", "llm", "weekplan.json"), "utf8")));
    assert.deepEqual(dayProblems(good, 1), []);
    const bad = { ...good, hook: "Hi", voiceover: good.voiceover + " This game-changer will unlock everything today.",
      instagram: { caption: "No pointer #a #b #c #d #e #f" }, facebook: { caption: "No tags" } };
    const p = dayProblems(bad, 2).join(" | ");
    for (const want of ["hook must be", "banned phrases", "at most 5 hashtags", "Link in bio", "1 to 3 hashtags", "on our Page", "dates"]) assert.ok(p.includes(want), `missing: ${want} in ${p}`);
  });
  await check("week plan: LinkedIn checks follow the W4 style guide", async () => {
    const good = JSON.parse(await fs.readFile(path.join(ROOT, "fixtures", "llm", "weekplan.json"), "utf8")).linkedin.post;
    assert.deepEqual(linkedinProblems(good), []);
    const bad = "Big news! Have you ever wondered what AI agents can really do for your team today?\n\n**Here's the thing.** Agree? #a #b #c #d";
    const p = linkedinProblems(bad).join(" | ");
    for (const want of ["120 to 220", "[YouTube link]", "Source:", "at most 3 hashtags", "under 15 words", "bold", "banned"]) assert.ok(p.includes(want), `missing: ${want} in ${p}`);
  });
  await check("link report has no failures or ungrounded links", async () => {
    const summary = JSON.parse(await fs.readFile(path.join(dir, "link_report.json"), "utf8"));
    assert.equal(summary.failures, 0);
    assert.equal(summary.ungrounded, 0);
    assert.ok(summary.checked > 5);
  });
  await check("HTML meets email requirements", async () => {
    const html = await fs.readFile(path.join(dir, "newsletter.html"), "utf8");
    assert.match(html, /max-width:600px/);
    assert.match(html, /@media only screen/);
    assert.match(html, /class="preheader"/);
    assert.match(html, /\{\{unsubscribe_url\}\}/);
    assert.doesNotMatch(html, /<script|<link|@import/i);
    assert.match(html, /<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:6px 0 18px 0;">/); // bulletproof button
    assert.match(html, /meet &amp; made|prices for hosted open models &amp; made/); // ampersand escaped once
    assert.doesNotMatch(html, /&amp;amp;/);
  });
  await check("subject rules accept real headlines and reject gimmicks", async () => {
    assert.deepEqual(subjectProblems("OpenAI cuts API prices · Hindi lands in Sheets"), []);
    assert.ok(subjectProblems("You won't believe this · AI is huge!").length >= 2);
    assert.ok(subjectProblems("Game-changer from Google · New model").length > 0);
    assert.ok(subjectProblems("Only one headline about something").length > 0);
    assert.ok(subjectProblems("A very long first headline that keeps going · and a second one too").length > 0);
    assert.ok(subjectProblems("What is next for agents? · Repos to try").length > 0);
    assert.equal(fallbackSubject("2026-12-21"), "AI brief this week: 21 Dec 2026");
    const ph = fallbackPreheader("## Introduction\nHi.\n\n## Big Story\nGoogle added AI helpers called minis to Workspace on 9 December, each with its own email address and calendar. More text.\n\n## Quick Updates\nx");
    assert.ok(ph.startsWith("Google added AI helpers") && ph.length <= 90, ph);
    const meta = JSON.parse(await fs.readFile(path.join(dir, "newsletter_meta.json"), "utf8"));
    assert.deepEqual(subjectProblems(meta.subject), []);
  });
  await check("plain text is clean", async () => {
    const txt = await fs.readFile(path.join(dir, "newsletter.txt"), "utf8");
    assert.match(txt, /INTRODUCTION\n=+/);
    assert.match(txt, /Read the paper → https:\/\/example\.org\/arxiv\/2601\.00001/);
    assert.doesNotMatch(txt, /<[a-z]+[^>]*>|&amp;/i);
    assert.match(txt, /prices for hosted open models & made/);
  });

  console.log("Dashboard API");
  const app = createApp(deps);
  const server: Server = await new Promise((resolve) => { const s = app.listen(env.PORT, env.HOST, () => resolve(s)); });
  const base = `http://127.0.0.1:${env.PORT}`;
  const call = (p: string, init: RequestInit = {}, auth = true) =>
    fetch(base + p, { ...init, headers: { "content-type": "application/json", ...(auth ? { "x-admin-token": env.ADMIN_TOKEN! } : {}) } });
  try {
    await check("API rejects requests without the token", async () => assert.equal((await call(`/api/state?date=${date}`, {}, false)).status, 401));
    await check("state reports all stages done and the unavailable source", async () => {
      const s = await (await call(`/api/state?date=${date}`)).json() as any;
      assert.equal(s.stages[1].status, "done");
      assert.equal(s.stages[3].status, "done");
      assert.ok(s.unavailable["top_tweets.md"]);
      assert.equal(s.sendMode, "dry-run");
    });
    await check("file endpoint blocks path traversal", async () => assert.equal((await call(`/api/file?date=${date}&name=../../.env`)).status, 400));
    await check("invalid date is rejected", async () => assert.equal((await call(`/api/state?date=../x`)).status, 400));
    await check("draft save works and reports structure warnings", async () => {
      const r = await (await call("/api/draft", { method: "PUT", body: JSON.stringify({ date, content: "## Introduction\nhi" }) })).json() as any;
      assert.equal(r.saved, true);
      assert.ok(r.warnings.length > 0);
      await fs.copyFile(path.join(dir, "final_draft.prev.md"), path.join(dir, "final_draft.md")).catch(() => undefined);
    });
    await check("final send needs explicit confirm", async () =>
      assert.equal((await call("/api/send", { method: "POST", body: JSON.stringify({ date, kind: "final" }) })).status, 400));
    await check("dry-run send writes an .eml and sends nothing", async () => {
      const r = await (await call("/api/send", { method: "POST", body: JSON.stringify({ date, kind: "final", confirm: true }) })).json() as any;
      assert.equal(r.sent, false);
      assert.ok(await exists(path.join(dir, "final_email_preview.eml")));
      const eml = await fs.readFile(path.join(dir, "final_email_preview.eml"), "utf8");
      assert.match(eml, /Content-Type: multipart\/alternative/);
    });
  } finally {
    server.close();
  }
  await fs.rm(out, { recursive: true, force: true });
  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((e) => {
  console.error("\nTEST FAILED:", e instanceof Error ? e.message : e);
  process.exit(1);
});
