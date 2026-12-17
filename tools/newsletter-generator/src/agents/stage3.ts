import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Deps } from "../lib/deps";
import { exists, readText, writeText } from "../lib/fsx";
import { renderEmailHtml, renderEmailText, validateEmailHtml } from "../lib/emailRender";
import { parseJsonFrom } from "../lib/json";
import { ROOT, runDir } from "../lib/paths";
import { readPrompt } from "../lib/prompts";
import type { Log } from "../lib/types";
import { subjectProblems } from "../lib/subject";

const DesignSchema = z.object({ subject: z.string().min(5).max(120), preheader: z.string().min(10).max(160) });

export async function runStage3(deps: Deps, date: string, log: Log): Promise<void> {
  const dir = runDir(deps.env, date);
  if (!(await exists(path.join(dir, "final_draft.md")))) throw new Error("Missing final_draft.md. Run Stage 2 first.");
  const md = await readText(dir, "final_draft.md");

  // The model writes only the subject line and preheader; layout is rendered deterministically
  // from a fixed, email-client-tested template.
  log("Writing subject line and preheader");
  const user = `Newsletter name: ${deps.env.NEWSLETTER_NAME}\nDate: ${date}\n\n<final_draft>\n${md}\n</final_draft>`;
  let { subject, preheader } = parseJsonFrom(await deps.llm.complete({ purpose: "design", system: readPrompt("stage3"), user, maxTokens: 500 }), DesignSchema);
  // One retry if the subject breaks the CEO's rules; if it still fails, the hand-off uses the fixed date subject.
  const problems = subjectProblems(subject);
  if (problems.length) {
    log(`Subject "${subject}" rejected (${problems.join("; ")}); asking once more`);
    ({ subject, preheader } = parseJsonFrom(await deps.llm.complete({
      purpose: "design", system: readPrompt("stage3"), maxTokens: 500,
      user: `${user}\n\nYour previous subject "${subject}" broke these rules: ${problems.join("; ")}. Write it again.`,
    }), DesignSchema));
  }

  const shell = await fs.readFile(path.join(ROOT, "templates", "email_shell.html"), "utf8");
  const unsubscribe = deps.env.UNSUBSCRIBE_URL;
  const input = { md, subject, name: deps.env.NEWSLETTER_NAME, unsubscribe };
  const html = renderEmailHtml({ ...input, shell, preheader });
  const text = renderEmailText(input);

  const issues = validateEmailHtml(html, unsubscribe);
  if (issues.length) throw new Error(`Generated HTML failed validation: ${issues.join("; ")}`);

  await writeText(dir, "newsletter.html", html);
  await writeText(dir, "newsletter.txt", text);
  await writeText(dir, "newsletter_meta.json", JSON.stringify({ subject, preheader }, null, 2));
  log("Saved newsletter.html, newsletter.txt (HTML validated: no external CSS/JS, mobile query, preheader, alt text, unsubscribe)");
}
