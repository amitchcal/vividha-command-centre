// Website search-readiness check for a prospect's own site. Plain page checks only (no Google data, no paid tool).
// Weighted 0-100 score in the style of the vault's seo-audit health score. Used by the "weak_seo" lead signal.
// It reads one public page plus robots.txt and sitemap.xml; it never logs in or submits anything.

export type SiteAudit = { score: number; issues: string[]; checked_at: string };
export type AuditFailure = { error: string };

type Check = { weight: number; ok: boolean; issue: string };

const tag = (html: string, re: RegExp) => re.exec(html)?.[1]?.replace(/\s+/g, " ").trim() ?? "";
const attr = (html: string, name: string, tagName = "meta") => {
  // Finds <meta name="x" content="y"> in either attribute order.
  const a = new RegExp(`<${tagName}\\b[^>]*\\b(?:name|property|rel)=["']${name}["'][^>]*>`, "i").exec(html)?.[0] ?? "";
  return /\b(?:content|href)=["']([^"']*)["']/i.exec(a)?.[1]?.trim() ?? "";
};

// Pure part: scores the home page HTML. robots and sitemap results are passed in.
export function auditHtml(html: string, url: string, extra: { robotsBlocksAll: boolean; hasSitemap: boolean }, now = new Date()): SiteAudit {
  const h = html.slice(0, 600_000);
  const title = tag(h, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const desc = attr(h, "description");
  const h1s = (h.match(/<h1\b/gi) ?? []).length;
  const imgs = h.match(/<img\b[^>]*>/gi) ?? [];
  const withAlt = imgs.filter((i) => /\balt=["'][^"']+["']/i.test(i)).length;
  const schema = /<script[^>]+application\/ld\+json[^>]*>[\s\S]*?"@type"\s*:\s*\[?\s*"(LocalBusiness|Organization|Dentist|MedicalBusiness|Store|Restaurant|ProfessionalService|[A-Za-z]*Business)"/i.test(h);
  const checks: Check[] = [
    { weight: 10, ok: /^https:/i.test(url), issue: "Site address does not use https" },
    { weight: 10, ok: title.length >= 10 && title.length <= 65, issue: title ? `Page title is ${title.length} characters (aim for 10 to 65)` : "No page title" },
    { weight: 10, ok: desc.length >= 50 && desc.length <= 170, issue: desc ? `Meta description is ${desc.length} characters (aim for 50 to 170)` : "No meta description" },
    { weight: 10, ok: h1s === 1, issue: h1s === 0 ? "No main heading (h1)" : `${h1s} main headings (h1); one is expected` },
    { weight: 10, ok: /<meta[^>]+name=["']viewport["']/i.test(h), issue: "No mobile viewport tag, so the site may not suit phones" },
    { weight: 5, ok: !!attr(h, "canonical", "link"), issue: "No canonical link" },
    { weight: 5, ok: /<html[^>]+\blang=["'][a-z-]+["']/i.test(h), issue: "No language set on the page" },
    { weight: 10, ok: schema, issue: "No local business structured data" },
    { weight: 5, ok: !!attr(h, "og:title") && !!attr(h, "og:image"), issue: "No social share title and image" },
    { weight: 10, ok: imgs.length === 0 || withAlt / imgs.length >= 0.8, issue: `${imgs.length - withAlt} of ${imgs.length} images have no alt text` },
    { weight: 5, ok: !extra.robotsBlocksAll, issue: "robots.txt blocks the whole site from search engines" },
    { weight: 10, ok: extra.hasSitemap, issue: "No sitemap.xml found" },
  ];
  const score = checks.reduce((n, c) => n + (c.ok ? c.weight : 0), 0);
  return { score, issues: checks.filter((c) => !c.ok).map((c) => c.issue), checked_at: now.toISOString() };
}

const SAFE_HOST = (host: string) => !(/^[\d.]+$|^\[|localhost$|\.local$|\.internal$/i.test(host));

export async function auditSite(url: string, f: typeof fetch = fetch): Promise<SiteAudit | AuditFailure> {
  let u: URL;
  try { u = new URL(url); } catch { return { error: "not a web address" }; }
  if (!/^https?:$/.test(u.protocol) || !SAFE_HOST(u.hostname)) return { error: "not a public web address" };
  const get = async (p: string, ms: number) => {
    const res = await f(new URL(p, u.origin).toString(), { signal: AbortSignal.timeout(ms), redirect: "follow", headers: { "user-agent": "VividhaCommandCentre/1.0 (site check)" } });
    return res;
  };
  try {
    const home = await get(u.pathname === "/" ? "/" : u.toString(), 8000);
    if (!home.ok) return { error: `the site answered ${home.status}` };
    const html = await home.text();
    const [robots, sitemap] = await Promise.all([
      get("/robots.txt", 5000).then(async (r) => (r.ok ? await r.text() : "")).catch(() => ""),
      get("/sitemap.xml", 5000).then((r) => r.ok).catch(() => false),
    ]);
    const blocksAll = /user-agent:\s*\*[\s\S]*?disallow:\s*\/\s*$/im.test(robots.slice(0, 20_000));
    return auditHtml(html, home.url || url, { robotsBlocksAll: blocksAll, hasSitemap: sitemap });
  } catch (e) {
    return { error: e instanceof Error && e.name === "TimeoutError" ? "the site did not answer in time" : "the site could not be opened" };
  }
}

export const isAudit = (x: SiteAudit | AuditFailure): x is SiteAudit => "score" in x;
