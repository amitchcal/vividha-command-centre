/** Extract http(s) URLs from free text or Markdown, trimming trailing punctuation. */
export function urlsIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s)>\]"'<]+/g) ?? [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?*_]+$/, "")))];
}

/** Normalise a URL for comparison (host case, fragment, trailing slash). */
export function normUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    return u.href.replace(/\/$/, "");
  } catch {
    return url;
  }
}
