// Health checks for the Phase 0 demo ("health page all green"). Traceability: US-05, NFR-Reliability.
// Each check is independent, time-boxed, and never returns a secret, only a status and a short note.

export type Status = "ok" | "warn" | "down" | "off"; // off = not configured yet
export type Check = { id: string; label: string; status: Status; note: string; ms?: number; phase: number };

type Fetch = typeof fetch;
export type HealthDeps = {
  fetch: Fetch;
  env: {
    supabaseUrl: string; supabaseServiceKey: string; anthropicKey: string; openaiKey: string;
    n8nBaseUrl: string; sharedSecret: string; telegramBotToken: string; brevoKey: string;
  };
  countBrands?: () => Promise<number>; // injected so tests do not need Supabase
};

const TIMEOUT_MS = 6000;

async function timed(id: string, label: string, phase: number, fn: () => Promise<[Status, string]>): Promise<Check> {
  const t = Date.now();
  try {
    const [status, note] = await Promise.race([
      fn(),
      new Promise<[Status, string]>((_, rej) => setTimeout(() => rej(new Error(`timed out after ${TIMEOUT_MS / 1000}s`)), TIMEOUT_MS)),
    ]);
    return { id, label, phase, status, note, ms: Date.now() - t };
  } catch (e) {
    return { id, label, phase, status: "down", note: e instanceof Error ? e.message : String(e), ms: Date.now() - t };
  }
}

export async function runHealth(d: HealthDeps): Promise<{ overall: Status; checks: Check[]; at: string }> {
  const { env, fetch: f } = d;
  const checks = await Promise.all([
    timed("supabase", "Supabase database (Mumbai)", 0, async () => {
      if (!env.supabaseUrl || !env.supabaseServiceKey) return ["off", "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set"];
      if (!d.countBrands) return ["warn", "no database client"];
      const n = await d.countBrands();
      return n > 0 ? ["ok", `connected, ${n} business units`] : ["warn", "connected, but no business units set up"];
    }),
    timed("claude", "Claude API (AI agents)", 0, async () => {
      if (!env.anthropicKey) return ["off", "ANTHROPIC_API_KEY not set"];
      // Lists models: proves the key works without spending tokens.
      const r = await f("https://api.anthropic.com/v1/models?limit=1", {
        headers: { "x-api-key": env.anthropicKey, "anthropic-version": "2023-06-01" }, cache: "no-store",
      });
      return r.ok ? ["ok", "key accepted"] : ["down", `HTTP ${r.status}`];
    }),
    timed("openai", "OpenAI (fallback)", 0, async () => {
      if (!env.openaiKey) return ["off", "optional: OPENAI_API_KEY not set"];
      const r = await f("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${env.openaiKey}` }, cache: "no-store" });
      return r.ok ? ["ok", "key accepted"] : ["warn", `HTTP ${r.status}`];
    }),
    timed("n8n", "n8n server (Hostinger)", 0, async () => {
      if (!env.n8nBaseUrl) return ["off", "N8N_BASE_URL not set: buy the server, then run infra/hostinger/setup.sh"];
      if (!env.n8nBaseUrl.startsWith("https://")) return ["warn", "N8N_BASE_URL must use https"];
      const r = await f(`${env.n8nBaseUrl}/healthz`, { cache: "no-store" });
      return r.ok ? ["ok", "server up"] : ["down", `HTTP ${r.status}`];
    }),
    timed("n8n_webhook", "n8n webhook round trip (secret header)", 0, async () => {
      if (!env.n8nBaseUrl || !env.sharedSecret) return ["off", "needs N8N_BASE_URL and N8N_SHARED_SECRET"];
      const r = await f(`${env.n8nBaseUrl}/webhook/core-health`, {
        method: "POST", headers: { "content-type": "application/json", "x-cc-secret": env.sharedSecret },
        body: JSON.stringify({ ping: Date.now() }), cache: "no-store",
      });
      if (!r.ok) return ["down", `HTTP ${r.status}: import n8n/workflows/00_Core/wf_core_health.json and activate it`];
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean };
      return j.ok ? ["ok", "workflow answered"] : ["warn", "workflow answered without ok:true"];
    }),
    timed("telegram", "Telegram CEO bot", 1, async () => {
      if (!env.telegramBotToken) return ["off", "TELEGRAM_BOT_TOKEN not set"];
      const r = await f(`https://api.telegram.org/bot${env.telegramBotToken}/getMe`, { cache: "no-store" });
      return r.ok ? ["ok", "bot token valid"] : ["down", `HTTP ${r.status}`];
    }),
    timed("brevo", "Brevo email", 3, async () => {
      if (!env.brevoKey) return ["ok", "handled by the n8n newsletter workflow (no key needed here)"];
      const r = await f("https://api.brevo.com/v3/account", { headers: { "api-key": env.brevoKey, accept: "application/json" }, cache: "no-store" });
      return r.ok ? ["ok", "key accepted"] : ["down", `HTTP ${r.status}`];
    }),
  ]);
  return { overall: overallOf(checks), checks, at: new Date().toISOString() };
}

// Phase 0 is green when every phase-0 check except the optional OpenAI fallback is ok.
export function overallOf(checks: Check[]): Status {
  const core = checks.filter((c) => c.phase === 0 && c.id !== "openai");
  if (core.some((c) => c.status === "down")) return "down";
  if (core.every((c) => c.status === "ok")) return "ok";
  return "warn";
}
