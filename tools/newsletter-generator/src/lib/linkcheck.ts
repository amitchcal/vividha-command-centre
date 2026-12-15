import { USER_AGENT } from "./http";
import { normUrl } from "./urls";

export type LinkStatus = "ok" | "warn" | "fail";
export interface LinkResult { url: string; status: LinkStatus; code?: number; note?: string }
export type LinkChecker = (urls: string[]) => Promise<LinkResult[]>;

/** Returns an error string if the URL is not a usable http(s) link, otherwise null. */
export function malformed(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "not an http(s) URL";
    if (!u.hostname.includes(".")) return "host has no domain";
    return null;
  } catch {
    return "not a valid URL";
  }
}

const BLOCKED_CODES = new Set([401, 403, 429, 999]);

async function checkOne(url: string): Promise<LinkResult> {
  const bad = malformed(url);
  if (bad) return { url, status: "fail", note: bad };
  const init = { redirect: "follow" as const, headers: { "User-Agent": USER_AGENT, Accept: "*/*" } };
  const attempt = async (method: "HEAD" | "GET") => {
    const res = await fetch(url, { ...init, method, signal: AbortSignal.timeout(10_000) });
    void res.body?.cancel();
    return res.status;
  };
  let code: number | undefined;
  try {
    code = await attempt("HEAD");
    if (code >= 400) code = await attempt("GET"); // many sites reject HEAD
  } catch {
    try { code = await attempt("GET"); } catch (e) {
      return { url, status: "fail", note: e instanceof Error ? e.message : "request failed" };
    }
  }
  if (code < 400) return { url, status: "ok", code };
  if (BLOCKED_CODES.has(code)) return { url, status: "warn", code, note: "site blocks automated checks; verify manually" };
  return { url, status: "fail", code, note: `HTTP ${code}` };
}

/** Online checker: HEAD with GET fallback, 10 s timeout, 5 requests at a time. */
export const checkLinksOnline: LinkChecker = async (urls) => {
  const results: LinkResult[] = new Array(urls.length);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const i = next++;
      results[i] = await checkOne(urls[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, urls.length) }, worker));
  return results;
};

export interface LinkSummary { checked: number; failures: number; warnings: number; ungrounded: number; checkedAt: string }

/** Build link_report.md plus a machine-readable summary. */
export function buildLinkReport(date: string, urls: string[], allowed: Set<string>, results: LinkResult[]) {
  const ungrounded = urls.filter((u) => !allowed.has(normUrl(u)));
  const fails = results.filter((r) => r.status === "fail");
  const warns = results.filter((r) => r.status === "warn");
  const row = (r: LinkResult) => `| ${r.url} | ${r.code ?? "-"} | ${r.note ?? ""} |`;
  const table = (rows: LinkResult[]) =>
    rows.length ? ["| URL | Status | Note |", "| --- | --- | --- |", ...rows.map(row)].join("\n") : "None.";
  const md = [
    `# Link report — ${date}`,
    "",
    `Checked ${results.length} link(s): ${results.length - fails.length - warns.length} ok, ${warns.length} warning(s), ${fails.length} failure(s).`,
    "",
    "## Failures",
    table(fails),
    "",
    "## Warnings (reachable but blocked or unverifiable)",
    table(warns),
    "",
    "## Links not found in the research files",
    "These URLs appear in the draft but in none of the five research files. Remove or verify them.",
    ungrounded.length ? ungrounded.map((u) => `- ${u}`).join("\n") : "None.",
    "",
  ].join("\n");
  const summary: LinkSummary = {
    checked: results.length,
    failures: fails.length,
    warnings: warns.length,
    ungrounded: ungrounded.length,
    checkedAt: new Date().toISOString(),
  };
  return { md, summary };
}
