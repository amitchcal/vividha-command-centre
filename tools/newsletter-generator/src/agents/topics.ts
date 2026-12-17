// Week-plan input (US-29, W6): ranks up to 7 topics from the finished issue. Every source URL must already be in the draft.
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Deps } from "../lib/deps";
import { writeText } from "../lib/fsx";
import { parseJsonFrom } from "../lib/json";
import { runDir } from "../lib/paths";
import { promptSection } from "../lib/prompts";
import type { Log } from "../lib/types";
import { normUrl, urlsIn } from "../lib/urls";

const TopicsSchema = z.object({
  topics: z.array(z.object({
    rank: z.number().int().min(1).max(10),
    title: z.string().min(3).max(120),
    angle: z.string().min(5).max(400),
    why_it_matters: z.string().min(5).max(400),
    section: z.string().min(2).max(60),
    source_urls: z.array(z.string().url()).min(1).max(5),
  })).min(1).max(10),
});

export type Topic = z.infer<typeof TopicsSchema>["topics"][number];

const FORBIDDEN_SECTIONS = /^(introduction|learning corner|closing notes)$/i;

/** Rank the issue's topics, drop any without a source from the draft, write top_topics.json and top_topics.md. */
export async function runTopics(deps: Deps, date: string, log: Log): Promise<Topic[]> {
  const dir = runDir(deps.env, date);
  const draft = await fs.readFile(path.join(dir, "final_draft.md"), "utf8");
  const grounded = new Set(urlsIn(draft).map(normUrl));

  log("Ranking the week's topics");
  const reply = await deps.llm.complete({
    purpose: "topics", system: promptSection("topics", "rank"), maxTokens: 3000,
    user: `<newsletter date="${date}">\n${draft}\n</newsletter>`,
  });
  const raw = parseJsonFrom(reply, TopicsSchema).topics;

  const kept: Topic[] = [];
  for (const t of [...raw].sort((a, b) => a.rank - b.rank)) {
    const urls = t.source_urls.filter((u) => grounded.has(normUrl(u)));
    if (!urls.length) { log(`Dropped topic "${t.title}": no source from the issue`); continue; }
    if (FORBIDDEN_SECTIONS.test(t.section.trim())) { log(`Dropped topic "${t.title}": from ${t.section}`); continue; }
    if (kept.some((k) => k.title.toLowerCase() === t.title.toLowerCase())) continue;
    kept.push({ ...t, source_urls: urls, rank: kept.length + 1 });
    if (kept.length === 7) break;
  }
  if (kept.length < 3) throw new Error(`Only ${kept.length} grounded topics found; at least 3 are needed for a week plan`);

  await writeText(dir, "top_topics.json", JSON.stringify({ date, topics: kept }, null, 2));
  await writeText(dir, "top_topics.md", [`# Top topics — ${date}`, "",
    ...kept.map((t) => `${t.rank}. **${t.title}** — ${t.angle} _(Why it matters: ${t.why_it_matters})_ ${t.source_urls.join(" ")}`), ""].join("\n"));
  log(`Saved top_topics.json (${kept.length} topics)`);
  return kept;
}
