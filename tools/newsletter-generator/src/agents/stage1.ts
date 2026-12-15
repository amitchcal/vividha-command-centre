import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { ConnectorContext } from "../connectors/types";
import { parseCsv } from "../lib/csv";
import type { Deps } from "../lib/deps";
import { writeText } from "../lib/fsx";
import { parseJsonFrom } from "../lib/json";
import { ROOT, runDir } from "../lib/paths";
import { promptSection } from "../lib/prompts";
import { errMsg, UnavailableError, type Log, type Theme } from "../lib/types";

const ThemesSchema = z.object({
  themes: z
    .array(z.object({ title: z.string().min(1), reason: z.string().min(1), source_type: z.enum(["idea", "metric", "feedback"]), source_ref: z.string().min(1) }))
    .min(3)
    .max(5),
});

const CONTEXT_DIR = path.join(ROOT, "context");
const REQUIRED_COLUMNS = ["subject", "open_rate", "click_rate", "avg_read_time"];

/** Read /context and format it as one prompt block. */
export async function readEditorialContext(): Promise<string> {
  const ideas = await fs.readFile(path.join(CONTEXT_DIR, "content_ideas.md"), "utf8");

  const rows = parseCsv(await fs.readFile(path.join(CONTEXT_DIR, "performance_data.csv"), "utf8"));
  const missing = REQUIRED_COLUMNS.filter((c) => !(rows[0] && c in rows[0]));
  if (missing.length) throw new Error(`performance_data.csv is missing column(s): ${missing.join(", ")}`);
  const perf = [...rows].sort((a, b) => Number(b.open_rate) - Number(a.open_rate)).slice(0, 40);

  const feedbackDir = path.join(CONTEXT_DIR, "feedback");
  const files = (await fs.readdir(feedbackDir)).filter((f) => f.endsWith(".txt"));
  const dated = await Promise.all(files.map(async (f) => ({ f, t: (await fs.stat(path.join(feedbackDir, f))).mtimeMs })));
  const recent = dated.sort((a, b) => b.t - a.t).slice(0, 20);
  const feedback = await Promise.all(
    recent.map(async ({ f }) => `--- ${f} ---\n${(await fs.readFile(path.join(feedbackDir, f), "utf8")).slice(0, 2000)}`),
  );

  return [
    "<content_ideas file=\"content_ideas.md\">", ideas, "</content_ideas>",
    "<performance_data file=\"performance_data.csv\" note=\"sorted by open_rate, highest first\">",
    "subject | open_rate | click_rate | avg_read_time",
    ...perf.map((r) => `${r.subject} | ${r.open_rate} | ${r.click_rate} | ${r.avg_read_time}`),
    "</performance_data>",
    "<subscriber_feedback>", feedback.join("\n\n") || "(none)", "</subscriber_feedback>",
  ].join("\n");
}

const renderThemes = (themes: Theme[], date: string) =>
  [
    `# Focus Themes — ${date}`,
    "",
    ...themes.map((t, i) => `${i + 1}. **${t.title}** — ${t.reason} _(Source: ${t.sourceType} — ${t.sourceRef})_`),
    "",
  ].join("\n");

export async function runStage1(deps: Deps, date: string, log: Log): Promise<void> {
  const dir = runDir(deps.env, date);

  log("Reading editorial context");
  const context = await readEditorialContext();
  log("Synthesizing focus themes");
  const reply = await deps.llm.complete({ purpose: "themes", system: promptSection("stage1", "themes"), user: context, maxTokens: 2000 });
  const themes: Theme[] = parseJsonFrom(reply, ThemesSchema).themes.map((t) => ({
    title: t.title, reason: t.reason, sourceType: t.source_type, sourceRef: t.source_ref,
  }));
  await writeText(dir, "focus_themes.md", renderThemes(themes, date));
  log(`Saved focus_themes.md (${themes.length} themes)`);

  const ctx: ConnectorContext = { config: deps.config, env: deps.env, llm: deps.llm, mcp: deps.mcp, now: deps.now(), log };
  log(`Running ${deps.connectors.length} connectors in parallel`);
  const results = await Promise.allSettled(deps.connectors.map((c) => c.research(themes, ctx)));

  for (const [i, c] of deps.connectors.entries()) {
    const r = results[i];
    let body: string;
    if (r.status === "fulfilled") {
      body = r.value;
      log(`${c.name}: ok`);
    } else {
      const reason = r.reason instanceof UnavailableError ? r.reason.message : errMsg(r.reason);
      body = `## UNAVAILABLE: ${reason}\n\nNo data was collected for this source. Later stages must not invent content for it.`;
      log(`${c.name}: UNAVAILABLE (${reason})`);
    }
    await writeText(dir, c.file, `# ${c.title} — ${date}\n\n${body}\n`);
  }
}
