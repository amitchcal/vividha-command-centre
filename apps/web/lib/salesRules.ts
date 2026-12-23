// Sales rules with no database or network: normalising, duplicates, suppression, scoring, CSV. Stories: S-01, S-02, S-03.

export const STAGES = ["found", "qualified", "contacted", "replied", "call_booked", "proposal_sent", "won", "lost", "parked"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  found: "Found", qualified: "Qualified", contacted: "Contacted", replied: "Replied", call_booked: "Call booked",
  proposal_sent: "Proposal sent", won: "Won", lost: "Lost", parked: "Parked",
};
export const isStage = (s: string): s is Stage => (STAGES as readonly string[]).includes(s);

const LEGAL = /\b(pvt|private|ltd|limited|llp|inc|co|company|the|m\/s)\b/g;
export const nameKey = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(LEGAL, " ").replace(/[^\p{L}\p{M}\p{N}]+/gu, "") || s.toLowerCase().replace(/\s+/g, "");
export const cityKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function normEmail(v: unknown): string | null {
  const s = clean(v).toLowerCase().replace(/^mailto:/, "");
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/.test(s) ? s : null;
}

// Indian numbers become +91XXXXXXXXXX; other numbers keep their country code. Too short or long is dropped.
export function normPhone(v: unknown): string | null {
  const raw = clean(v).split(/[,/;|]/)[0];
  if (!raw) return null;
  const plus = raw.trim().startsWith("+");
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (!plus && d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (!plus && d.length === 10) d = `91${d}`;
  return d.length >= 10 && d.length <= 15 ? `+${d}` : null;
}

export function webUrl(v: unknown): string | null {
  let s = clean(v);
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || u.username) return null;
    return u.toString();
  } catch { return null; }
}

export const domainOf = (v: unknown): string | null => {
  const u = webUrl(v);
  return u ? new URL(u).hostname.toLowerCase().replace(/^www\./, "") : null;
};

// Shared hosts and free mail are not a company's own domain: never match duplicates or block on them.
const SHARED = ["gmail.com", "yahoo.com", "yahoo.co.in", "outlook.com", "hotmail.com", "rediffmail.com", "live.com", "icloud.com",
  "facebook.com", "instagram.com", "linkedin.com", "google.com", "sites.google.com", "business.site", "wixsite.com", "wordpress.com",
  "blogspot.com", "justdial.com", "indiamart.com", "sulekha.com", "youtube.com", "wa.me", "linktr.ee"];
export const ownDomain = (d: string | null) => (d && !SHARED.some((s) => d === s || d.endsWith(`.${s}`)) ? d : null);

export type Suppression = { kind: "email" | "phone" | "domain" | "company"; value: string };

// What we store and compare for an opt-out. Returns null when the value is not usable.
export function suppressionValue(kind: string, v: string): string | null {
  if (kind === "email") return normEmail(v);
  if (kind === "phone") return normPhone(v);
  if (kind === "domain") return ownDomain(domainOf(v.replace(/^.*@/, "")));
  if (kind === "company") return v.trim() ? nameKey(v) : null;
  return null;
}

export type Party = { company: string; website?: string | null; emails?: (string | null)[]; phones?: (string | null)[] };

export function isSuppressed(p: Party, list: Suppression[]): boolean {
  const emails = (p.emails ?? []).map(normEmail).filter(Boolean) as string[];
  const phones = (p.phones ?? []).map(normPhone).filter(Boolean) as string[];
  const domains = [domainOf(p.website), ...emails.map((e) => e.split("@")[1])].filter(Boolean) as string[];
  const key = nameKey(p.company);
  return list.some((s) =>
    s.kind === "email" ? emails.includes(s.value)
    : s.kind === "phone" ? phones.includes(s.value)
    : s.kind === "domain" ? domains.some((d) => d === s.value || d.endsWith(`.${s.value}`))
    : key === s.value);
}

// AG-09 lead score, 0 to 100, with the reasons shown to the CEO. Rules, not a model, so it is repeatable.
export function scoreLead(x: { need?: number; email?: boolean; phone?: boolean; person?: boolean; verified?: boolean }) {
  const need = Math.max(0, Math.min(3, Math.round(x.need ?? 0)));
  const parts: [number, string][] = [
    [need * 15, `need for the offer ${need}/3`],
    [x.email ? 20 : 0, "business email"],
    [x.phone ? 15 : 0, "business phone"],
    [x.person ? 10 : 0, "named person"],
    [x.verified ? 10 : 0, "contact seen on source page"],
  ];
  const used = parts.filter(([n]) => n > 0);
  return { score: used.reduce((a, [n]) => a + n, 0), reasons: used.map(([n, why]) => `+${n} ${why}`) };
}

// RFC-4180 style CSV: quotes, doubled quotes, commas and line breaks inside quotes.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

const HEADERS: Record<string, string[]> = {
  company: ["company", "business", "businessname", "companyname", "clinic", "firm"],
  sector: ["sector", "industry", "category"],
  city: ["city", "location"],
  website: ["website", "url", "site"],
  name: ["contactname", "name", "person", "contact"],
  role: ["role", "designation", "title"],
  email: ["email", "emailid", "emailaddress"],
  phone: ["phone", "mobile", "phonenumber", "contactnumber"],
  source: ["source", "sourcelink", "sourceurl"],
  date: ["date", "datecaptured", "capturedon"],
};

export type CsvLead = Record<keyof typeof HEADERS | "line", string>;

// Accepts 2026-12-21 or 21/12/2026 (day first). Returns null for anything else or an impossible date.
export function isoDate(v: string): string | null {
  const a = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const b = v.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const [y, m, d] = a ? [+a[1], +a[2], +a[3]] : b ? [+b[3], +b[2], +b[1]] : [0, 0, 0];
  const t = new Date(Date.UTC(y, m - 1, d));
  return y && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
}

export function readCsvLeads(text: string): { rows: CsvLead[]; problems: string[] } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { rows: [], problems: ["The file is empty."] };
  const keys = head.map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const col: Record<string, number> = {};
  for (const [field, names] of Object.entries(HEADERS)) {
    const i = names.map((n) => keys.indexOf(n)).find((x) => x >= 0);
    if (i !== undefined) col[field] = i;
  }
  const missing = ["company", "source", "date"].filter((f) => col[f] === undefined);
  if (missing.length) return { rows: [], problems: [`Missing column(s): ${missing.join(", ")}.`] };
  const rows: CsvLead[] = [];
  const problems: string[] = [];
  body.forEach((r, i) => {
    const o = { line: String(i + 2) } as CsvLead;
    for (const f of Object.keys(HEADERS)) o[f as keyof CsvLead] = (col[f] === undefined ? "" : r[col[f]] ?? "").trim();
    const why = !o.company ? "no company name" : !o.source ? "no source" : !isoDate(o.date) ? "no valid date (use 2026-12-21 or 21/12/2026)" : "";
    if (why) problems.push(`Row ${o.line}: ${why}`);
    else rows.push({ ...o, date: isoDate(o.date)! });
  });
  return { rows, problems };
}

export const todayIst = (now = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);
export const isOverdue = (on: string | null, stage: string, today = todayIst()) =>
  !!on && on < today && !["won", "lost", "parked"].includes(stage);

// Need (0 to 3) from facts the server holds, not from the searcher's opinion. Used for the two small-business signals.
export function needFromSignal(signal: string, x: { need: number; hasSite: boolean; rating: number | null; reviews: number | null; siteScore: number | null; auditFailed?: boolean }): number {
  if (signal === "no_website") {
    if (x.hasSite || x.rating === null) return 0;
    const n = x.reviews ?? 0;
    return x.rating >= 4 && n >= 20 ? 3 : x.rating >= 4 && n >= 10 ? 2 : 1;
  }
  if (signal === "weak_seo") {
    if (!x.hasSite) return 0;
    if (x.auditFailed || x.siteScore === null) return 1;
    return x.siteScore < 50 ? 3 : x.siteScore < 70 ? 2 : 0;
  }
  return x.need;
}
