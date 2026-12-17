// Hands a finished issue to the Vividha Command Centre as a newsletter awaiting CEO approval.
// After approval the Command Centre sends it through Brevo (Vividha: straight to the list); nothing is sent from here.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { assertDate, todayLocal } from "../src/lib/paths";
import { fallbackSubject, subjectProblems } from "../src/lib/subject";

const env = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  CC_BRAND_ID: z.string().regex(/^[a-z0-9_-]{2,40}$/).default("vividha"),
  OUTPUT_DIR: z.string().default("output"),
}).parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v)));

const arg = process.argv.indexOf("--date");
const date = assertDate(arg >= 0 ? process.argv[arg + 1] : todayLocal());
const dir = join(env.OUTPUT_DIR, date);

async function main() {
  const meta = z.object({ subject: z.string().min(5), preheader: z.string().min(10) })
    .parse(JSON.parse(await readFile(join(dir, "newsletter_meta.json"), "utf8")));
  const text = await readFile(join(dir, "newsletter.txt"), "utf8");
  const html = await readFile(join(dir, "newsletter.html"), "utf8");
  // Ranked topics for the week plan (US-29); optional so an issue can still be handed over without them.
  const topics = await readFile(join(dir, "top_topics.json"), "utf8").then((t) => JSON.parse(t).topics).catch(() => []);

  // Subject (CEO, 17 Dec 2026): two real headlines from the issue, e.g. "OpenAI cuts API prices · Hindi lands in Sheets".
  // If the model's subject breaks the rules, fall back to "AI brief this week: <date>" and record why.
  const problems = subjectProblems(meta.subject);
  const subject = problems.length ? fallbackSubject(date) : meta.subject.trim();
  if (problems.length) console.warn(`Subject "${meta.subject}" not used (${problems.join("; ")}); using "${subject}".`);

  // body = plain text, which the current Brevo step turns into the email; meta.html keeps the designed version.
  const row = {
    brand_id: env.CC_BRAND_ID, agent_id: "AG-08", channel: "email", type: "newsletter",
    status: "needs_approval", title: subject, body: text,
    meta: { preheader: meta.preheader, html, model_subject: meta.subject, subject_problems: problems, top_topics: topics, source: "newsletter-generator", issue_date: date },
  };

  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/content_items`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json", Prefer: "return=representation",
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) throw new Error(`Hand-off failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  const [saved] = (await res.json()) as { id: string }[];
  await writeFile(join(dir, "handoff.json"), JSON.stringify({ newsletter_item_id: saved.id, brand_id: env.CC_BRAND_ID, date }));
  console.log(`Newsletter ${saved.id} is waiting in Pending actions (${env.CC_BRAND_ID}).`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
