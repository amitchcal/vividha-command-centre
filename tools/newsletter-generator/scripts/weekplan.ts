// CLI (US-29, W8): after the hand-off, draft the week plan from top_topics.json and put it in the Command Centre.
// Day 0 is the newsletter; days 1-7 start the next day. Everything is created as drafts awaiting approval.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { dayRows, draftDay, POST_TIME_IST, type PlanBrand } from "../src/agents/weekplan";
import type { Topic } from "../src/agents/topics";
import { AnthropicLLM } from "../src/lib/llm";
import { loadEnv } from "../src/lib/env";
import { assertDate, todayLocal } from "../src/lib/paths";

const env = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  OUTPUT_DIR: z.string().default("output"),
  CC_BRAND_NAME: z.string().default("Vividha Enterprise"),
  CC_CONTACT_EMAIL: z.string().email().default("info@vividhaenterprise.com"),
}).parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v)));

const arg = process.argv.indexOf("--date");
const date = assertDate(arg >= 0 ? process.argv[arg + 1] : todayLocal());
const dir = join(env.OUTPUT_DIR, date);

async function rest(path: string, method: string, body?: unknown) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function main() {
  const handoff = JSON.parse(await readFile(join(dir, "handoff.json"), "utf8")) as { newsletter_item_id: string; brand_id: string };
  const topics = (JSON.parse(await readFile(join(dir, "top_topics.json"), "utf8")).topics as Topic[]).slice(0, 7);
  const newsletter = await readFile(join(dir, "final_draft.md"), "utf8");
  const brand: PlanBrand = { id: handoff.brand_id, name: env.CC_BRAND_NAME, contactEmail: env.CC_CONTACT_EMAIL };
  const llm = new AnthropicLLM(loadEnv());

  const [plan] = await rest("week_plans", "POST", {
    brand_id: brand.id, newsletter_item_id: handoff.newsletter_item_id, issue_date: date, start_date: addDays(date, 1),
    topics: topics.map((t, i) => ({ ...t, day: i + 1 })),
  });
  console.log(`Week plan ${plan.id}: drafting ${topics.length} days`);

  const results = await Promise.allSettled(topics.map((t, i) => draftDay(llm, brand, t, i + 1, newsletter)));
  const rows: Record<string, unknown>[] = [];
  const errors: string[] = [];
  results.forEach((r, i) => {
    const day = i + 1;
    if (r.status === "fulfilled") rows.push(...dayRows(plan.id, brand, topics[i], day, r.value, `${addDays(date, day)}T${POST_TIME_IST}+05:30`));
    else errors.push(`Day ${day}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`.slice(0, 400));
  });
  if (rows.length) await rest("content_items", "POST", rows);

  const ok = results.some((r) => r.status === "fulfilled");
  await rest(`week_plans?id=eq.${plan.id}`, "PATCH", {
    status: ok ? "needs_approval" : "failed", last_error: errors.length ? errors.join(" | ") : null, updated_at: new Date().toISOString(),
  });
  console.log(`Week plan ${plan.id}: ${rows.length} drafts created${errors.length ? `; ${errors.length} day(s) failed` : ""}.`);
  if (!ok) process.exit(1);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
