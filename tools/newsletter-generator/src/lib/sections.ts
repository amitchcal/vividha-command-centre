/** The eight newsletter sections (Top Tweets dropped while X is off, CEO 15 Dec 2026), in required order. Headings in final_draft.md must match exactly. */
export const SECTIONS = [
  "Introduction",
  "Big Story",
  "Quick Updates",
  "Research Papers",
  "GitHub Repos",
  "Learning Corner",
  "Top AI Products",
  "Closing Notes",
] as const;

/** Return a list of problems with a draft's section structure (empty list = valid). */
export function validateDraft(md: string): string[] {
  const issues: string[] = [];
  const parts = md.split(/^##\s+/m).slice(1);
  const titles = parts.map((p) => p.split("\n")[0].trim());
  if (titles.length !== SECTIONS.length || SECTIONS.some((s, i) => titles[i] !== s)) {
    issues.push(`Section headings must be exactly, in order: ${SECTIONS.join(", ")}. Found: ${titles.join(", ") || "none"}.`);
  } else {
    parts.forEach((p, i) => {
      if (!p.split("\n").slice(1).join("\n").trim()) issues.push(`Section "${SECTIONS[i]}" is empty.`);
    });
  }
  return issues;
}
