import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./paths";

const cache = new Map<string, string>();

/** Load /prompts/<name>.md. */
export function readPrompt(name: string): string {
  if (!cache.has(name)) cache.set(name, fs.readFileSync(path.join(ROOT, "prompts", `${name}.md`), "utf8"));
  return cache.get(name)!;
}

/** Return one `<!-- section: x -->` block of a prompt file. */
export function promptSection(file: string, section: string): string {
  const text = readPrompt(file);
  const re = new RegExp(`<!--\\s*section:\\s*${section}\\s*-->([\\s\\S]*?)(?=<!--\\s*section:|$)`);
  const m = text.match(re);
  if (!m) throw new Error(`Prompt section "${section}" not found in prompts/${file}.md`);
  return m[1].trim();
}
