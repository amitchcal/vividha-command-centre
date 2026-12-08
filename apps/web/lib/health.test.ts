// Run: npm test (Node 22+). Checks the health logic without network or database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runHealth, overallOf, type HealthDeps } from "./health.ts";

const env = { supabaseUrl: "", supabaseServiceKey: "", anthropicKey: "", openaiKey: "", n8nBaseUrl: "", sharedSecret: "", telegramBotToken: "", brevoKey: "" };
const okFetch = (async (url: string) =>
  new Response(JSON.stringify({ ok: true }), { status: url.includes("bad") ? 500 : 200 })) as unknown as typeof fetch;

test("nothing configured: overall warn, all off", async () => {
  const r = await runHealth({ fetch: okFetch, env });
  assert.equal(r.overall, "warn");
  assert.ok(r.checks.every((c) => c.status === "off"));
});

test("all phase-0 services configured and answering: overall ok", async () => {
  const d: HealthDeps = {
    fetch: okFetch,
    env: { ...env, supabaseUrl: "https://x.supabase.co", supabaseServiceKey: "k", anthropicKey: "k", n8nBaseUrl: "https://n8n.example.com", sharedSecret: "s" },
    countBrands: async () => 3,
  };
  const r = await runHealth(d);
  assert.equal(r.overall, "ok");
  assert.equal(r.checks.find((c) => c.id === "supabase")?.note, "3 brands seeded");
});

test("a failing core service makes overall down, with the HTTP status", async () => {
  const r = await runHealth({ fetch: okFetch, env: { ...env, n8nBaseUrl: "https://bad.example.com" } });
  assert.equal(r.overall, "down");
  assert.match(r.checks.find((c) => c.id === "n8n")!.note, /HTTP 500/);
});

test("plain http n8n url is refused", async () => {
  const r = await runHealth({ fetch: okFetch, env: { ...env, n8nBaseUrl: "http://n8n.example.com" } });
  assert.equal(r.checks.find((c) => c.id === "n8n")?.status, "warn");
});

test("optional OpenAI and later-phase checks never block green", () => {
  const base = { label: "", note: "", phase: 0 };
  const s = overallOf([
    { ...base, id: "supabase", status: "ok" }, { ...base, id: "openai", status: "off" },
    { ...base, id: "telegram", status: "off", phase: 1 },
  ]);
  assert.equal(s, "ok");
});
