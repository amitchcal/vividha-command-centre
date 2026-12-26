import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Deps } from "../lib/deps";
import { exists, readText, writeText } from "../lib/fsx";
import { buildLinkReport } from "../lib/linkcheck";
import { ROOT, runDir } from "../lib/paths";
import { readPrompt } from "../lib/prompts";
import { SECTIONS, validateDraft } from "../lib/sections";
import type { Log } from "../lib/types";
import { normUrl, urlsIn } from "../lib/urls";

export const RESEARCH_FILES = ["web_research.md", "arxiv_papers.md", "github_repos.md", "product_hunt.md", "top_tweets.md"];

export async function runStage2(deps: Deps, date: string, log: Log): Promise<void> {
  const dir = runDir(deps.env, date);
  for (const f of ["focus_themes.md", ...RESEARCH_FILES]) {
    if (!(await exists(path.join(dir, f)))) throw new Error(`Missing ${f}. Run Stage 1 first.`);
  }

  const themes = await readText(dir, "focus_themes.md");
  const research = await Promise.all(RESEARCH_FILES.map(async (f) => ({ f, text: await readText(dir, f) })));
  const template = await fs.readFile(path.join(ROOT, "templates", "sample_newsletter_template.md"), "utf8");

  const user = [
    `Newsletter date: ${date}`,
    `Newsletter name: ${deps.env.NEWSLETTER_NAME}`,
    "",
    `<focus_themes>\n${themes}\n</focus_themes>`,
    "",
    ...research.map((r) => `<research_file name="${r.f}">\n${r.text}\n</research_file>`),
    "",
    `<structure_template>\n${template}\n</structure_template>`,
  ].join("\n");

  const system = readPrompt("stage2");
  log("Generating final_draft.md");
  let draft = await deps.llm.complete({ purpose: "draft", system, user, maxTokens: 12000 });
  let issues = validateDraft(draft);
  if (issues.length) {
    log(`Draft failed structure check (${issues.join(" ")}); retrying once`);
    draft = await deps.llm.complete({
      purpose: "draft", system,
      user: `${user}\n\nYour previous draft was rejected for these reasons:\n${issues.join("\n")}\nReturn the corrected full draft only.`,
      maxTokens: 12000,
    });
    issues = validateDraft(draft);
    if (issues.length) throw new Error(`Draft is invalid after retry: ${issues.join(" ")}`);
  }

  // Keep the previous draft (it may contain human edits) before overwriting.
  if (await exists(path.join(dir, "final_draft.md"))) await fs.copyFile(path.join(dir, "final_draft.md"), path.join(dir, "final_draft.prev.md"));
  await writeText(dir, "final_draft.md", draft.trim() + "\n");
  log(`Saved final_draft.md (${SECTIONS.length} sections)`);

  // Every link must be (a) present in the research files and (b) reachable.
  const allowed = new Set(research.flatMap((r) => urlsIn(r.text)).map(normUrl));
  const urls = urlsIn(draft);
  log(`Checking ${urls.length} link(s)`);
  const results = await deps.checkLinks(urls);
  const { md, summary } = buildLinkReport(date, urls, allowed, results);
  await writeText(dir, "link_report.md", md);
  await writeText(dir, "link_report.json", JSON.stringify(summary, null, 2));
  log(`Link report: ${summary.failures} failure(s), ${summary.warnings} warning(s), ${summary.ungrounded} not in research`);
}

export const DraftSaveSchema = z.object({ content: z.string().min(1).max(200_000) });
