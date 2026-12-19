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

// Inputs come from the run's output folder, or (re-run of the week plan only) from the newsletter item in Supabase:
// NEWSLETTER_ITEM_ID set -> body text, meta.top_topics and meta.issue_date are read from content_items.
async function loadInputs() {
  const itemId = process.env.NEWSLETTER_ITEM_ID;
  if (itemId) {
    const [item] = await rest(`content_items?id=eq.${encodeURIComponent(itemId)}&select=id,brand_id,body,meta`, "GET");
    if (!item) throw new Error(`Newsletter ${itemId} not found`);
    const topics = (item.meta?.top_topics ?? []) as Topic[];
    if (!topics.length) throw new Error(`Newsletter ${itemId} has no top_topics in meta`);
    return { itemId: item.id as string, brandId: item.brand_id as string, issueDate: assertDate(item.meta?.issue_date ?? date), topics, newsletter: String(item.body ?? "") };
  }
  const handoff = JSON.parse(await readFile(join(dir, "handoff.json"), "utf8")) as { newsletter_item_id: string; brand_id: string };
  const topics = JSON.parse(await readFile(join(dir, "top_topics.json"), "utf8")).topics as Topic[];
  return { itemId: handoff.newsletter_item_id, brandId: handoff.brand_id, issueDate: date, topics, newsletter: await readFile(join(dir, "final_draft.md"), "utf8") };
}

async function main() {
  const input = await loadInputs();
  const topics = input.topics.slice(0, 7);
  const brand: PlanBrand = { id: input.brandId, name: env.CC_BRAND_NAME, contactEmail: env.CC_CONTACT_EMAIL };
  const llm = new AnthropicLLM(loadEnv());
  const planBody = { brand_id: brand.id, newsletter_item_id: input.itemId, issue_date: input.issueDate, start_date: addDays(input.issueDate, 1),
    topics: topics.map((t, i) => ({ ...t, day: i + 1 })), status: "drafting", last_error: null };

  // One plan per newsletter: reuse a plan left in drafting or failed; never touch one that is waiting or decided.
  const [existing] = await rest(`week_plans?newsletter_item_id=eq.${input.itemId}&select=id,status`, "GET");
  let planId: string;
  if (existing) {
    if (!["drafting", "failed"].includes(existing.status)) throw new Error(`Week plan ${existing.id} is already ${existing.status}; not redrafting`);
    await rest(`content_items?week_plan_id=eq.${existing.id}`, "DELETE");
    await rest(`week_plans?id=eq.${existing.id}`, "PATCH", planBody);
    planId = existing.id;
  } else {
    planId = (await rest("week_plans", "POST", planBody))[0].id;
  }
  console.log(`Week plan ${planId}: drafting ${topics.length} days`);

  try {
    const results = await Promise.allSettled(topics.map((t, i) => draftDay(llm, brand, t, i + 1, input.newsletter)));
    const rows: Record<string, unknown>[] = [];
    const errors: string[] = [];
    results.forEach((r, i) => {
      const day = i + 1;
      if (r.status === "fulfilled") rows.push(...dayRows(planId, brand, topics[i], day, r.value, `${addDays(input.issueDate, day)}T${POST_TIME_IST}+05:30`));
      else errors.push(`Day ${day}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`.slice(0, 400));
    });
    if (rows.length) await rest("content_items", "POST", rows);
    const ok = rows.length > 0;
    await rest(`week_plans?id=eq.${planId}`, "PATCH", {
      status: ok ? "needs_approval" : "failed", last_error: errors.length ? errors.join(" | ") : null, updated_at: new Date().toISOString(),
    });
    console.log(`Week plan ${planId}: ${rows.length} drafts created${errors.length ? `; ${errors.length} day(s) failed` : ""}.`);
    if (!ok) process.exit(1);
  } catch (e) {
    // Never leave a plan stuck in "drafting": record the error so the Command Centre shows it.
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 900);
    await rest(`week_plans?id=eq.${planId}`, "PATCH", { status: "failed", last_error: msg, updated_at: new Date().toISOString() }).catch(() => undefined);
    throw e;
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
