// Sales data access (server only). Every lead goes in through addLead, so duplicates and opt-outs are always checked.
import { cfg } from "./config";
import { db } from "./db";
import { buildPrompt, buildSectorPrompt, checkProspects, checkSectors, readJson, searchWithClaude, seenOnPage, type Signal } from "./salesFinder";
import { auditSite, isAudit } from "./salesAudit";
import { cityKey, domainOf, isSuppressed, nameKey, needFromSignal, ownDomain, scoreLead, todayIst, type Suppression } from "./salesRules";

export const MAX_PER_RUN = 15;
export const MAX_RUNS_PER_DAY = 25;   // cost guard: each run is up to 10 web searches plus one long reply
export const STALE_MS = 6 * 60_000;

export type Segment = { id: string; brand_id: string; offer: string; sector: string; city: string; country: string; ideal: string; status: "active" | "paused"; signal: Signal };
export type Run = {
  id: string; segment_id: string; status: "running" | "done" | "error"; requested: number; found: number; added: number;
  duplicates: number; suppressed: number; rejected: { company: string; why: string }[]; searches: number; error: string | null; started_at: string;
};

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

// PostgREST returns at most 1000 rows per request.
async function all<T>(table: string, columns: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from(table).select(columns).order("id").range(from, from + 999);
    fail(error);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

export async function listSegments(): Promise<Segment[]> {
  const { data, error } = await db().from("sales_segments").select("id,brand_id,offer,sector,city,country,ideal,status,signal").order("status").order("sector");
  fail(error);
  return (data ?? []) as Segment[];
}

export const listSuppressions = () => all<Suppression & { id: string; reason: string; created_at: string }>("sales_suppressions", "id,kind,value,reason,created_at");

export type LeadInput = {
  brand_id: string; offer: string; segment_id: string | null; company: string; sector: string; city: string;
  website: string | null; source_url: string | null; source_note: string; captured_on: string; added_by: "finder" | "csv" | "manual";
  contact: { name: string; role: string; email: string | null; phone: string | null; verified: boolean };
  need?: number; evidence?: string;
  signals?: { rating: number | null; review_count: number | null; review_source: string | null; site_score: number | null; site_audit: unknown | null };
};

export type AddResult = "added" | "duplicate" | "suppressed";

// Loads what is needed to spot duplicates and opt-outs once per batch; add() and addMany() keep it up to date.
// Duplicates are per unit (brand): the same business can be a lead for two units. Opt-outs apply to every unit.
export async function leadBook() {
  const [accounts, contacts, blocks] = await Promise.all([
    all<{ id: string; brand_id: string; company: string; name_key: string; city_key: string; city: string; domain: string | null }>("sales_accounts", "id,brand_id,company,name_key,city_key,city,domain"),
    all<{ id: string; account_id: string; email: string | null; phone: string | null }>("sales_contacts", "id,account_id,email,phone"),
    listSuppressions(),
  ]);
  const brandOf = new Map(accounts.map((a) => [a.id, a.brand_id]));
  const names = new Set(accounts.map((a) => `${a.brand_id}|${a.name_key}|${a.city_key}`));
  const domains = new Set(accounts.filter((a) => a.domain).map((a) => `${a.brand_id}|${a.domain}`));
  const emails = new Set(contacts.filter((c) => c.email && brandOf.has(c.account_id)).map((c) => `${brandOf.get(c.account_id)}|${c.email}`));
  const phones = new Set(contacts.filter((c) => c.phone && brandOf.has(c.account_id)).map((c) => `${brandOf.get(c.account_id)}|${c.phone}`));

  // Opt-out first (all units), then a duplicate inside the same unit. Returns the keys to remember when the lead is accepted.
  function check(x: LeadInput) {
    const { email, phone } = x.contact;
    if (isSuppressed({ company: x.company, website: x.website, emails: [email], phones: [phone] }, blocks)) return { result: "suppressed" as const };
    const key = `${x.brand_id}|${nameKey(x.company)}|${cityKey(x.city)}`;
    const domain = ownDomain(domainOf(x.website));
    if (names.has(key) || (domain && domains.has(`${x.brand_id}|${domain}`)) || (email && emails.has(`${x.brand_id}|${email}`)) || (phone && phones.has(`${x.brand_id}|${phone}`)))
      return { result: "duplicate" as const };
    return { result: null, key, domain };
  }
  function remember(x: LeadInput, key: string, domain: string | null) {
    names.add(key); if (domain) domains.add(`${x.brand_id}|${domain}`);
    if (x.contact.email) emails.add(`${x.brand_id}|${x.contact.email}`);
    if (x.contact.phone) phones.add(`${x.brand_id}|${x.contact.phone}`);
  }
  const accountRow = (x: LeadInput, domain: string | null) => ({
    brand_id: x.brand_id, segment_id: x.segment_id, company: x.company, name_key: nameKey(x.company), sector: x.sector,
    city: x.city, city_key: cityKey(x.city), website: x.website, domain, source_url: x.source_url, source_note: x.source_note,
    captured_on: x.captured_on, added_by: x.added_by,
    ...(x.signals ? { rating: x.signals.rating, review_count: x.signals.review_count, review_source: x.signals.review_source, site_score: x.signals.site_score, site_audit: x.signals.site_audit } : {}),
  });
  const hasContact = (x: LeadInput) => !!(x.contact.email || x.contact.phone || x.contact.name);
  const contactRow = (x: LeadInput, id: string) => ({
    account_id: id, ...x.contact, source_url: x.source_url, basis: `Business contact published for enquiries; source: ${x.source_note}`,
  });
  const oppRow = (x: LeadInput, id: string) => {
    const s = scoreLead({ need: x.need, email: !!x.contact.email, phone: !!x.contact.phone, person: !!x.contact.name, verified: x.contact.verified });
    return { account_id: id, brand_id: x.brand_id, offer: x.offer, score: s.score, score_reasons: s.reasons };
  };
  const actRow = (x: LeadInput, id: string) => ({ account_id: id, kind: "added", actor: x.added_by === "finder" ? "AG-17" : "ceo", note: x.evidence || x.source_note });

  async function add(x: LeadInput): Promise<AddResult> {
    const c = check(x);
    if (c.result) return c.result;
    const { data: acc, error } = await db().from("sales_accounts").insert(accountRow(x, c.domain)).select("id").single();
    if (error?.code === "23505") return "duplicate";
    fail(error);
    const id = acc!.id as string;
    // Not one transaction: if a later insert fails, remove the business (its rows cascade) so it can be added again.
    try {
      if (hasContact(x)) fail((await db().from("sales_contacts").insert(contactRow(x, id))).error);
      fail((await db().from("sales_opportunities").insert(oppRow(x, id))).error);
      fail((await db().from("sales_activities").insert(actRow(x, id))).error);
    } catch (e) {
      await db().from("sales_accounts").delete().eq("id", id);
      throw e;
    }
    remember(x, c.key, c.domain);
    return "added";
  }

  // Bulk path for imports: checks every row in memory, then inserts in chunks (accounts, then contacts, opportunities and
  // activities, one call each per chunk). Stops cleanly once the time budget is used up; unprocessed rows come back as "pending".
  async function addMany(items: LeadInput[], o: { budgetMs?: number; chunk?: number } = {}): Promise<{ results: (AddResult | "pending")[]; stopped: boolean }> {
    const results: (AddResult | "pending")[] = items.map(() => "pending");
    const deadline = Date.now() + (o.budgetMs ?? 200_000);
    const size = o.chunk ?? 100;
    for (let from = 0; from < items.length; from += size) {
      if (Date.now() > deadline) return { results, stopped: true };
      const part: { i: number; x: LeadInput; key: string; domain: string | null }[] = [];
      items.slice(from, from + size).forEach((x, k) => {
        const c = check(x);
        if (c.result) results[from + k] = c.result;
        else { part.push({ i: from + k, x, key: c.key, domain: c.domain }); remember(x, c.key, c.domain); }
      });
      if (!part.length) continue;
      const { data, error } = await db().from("sales_accounts").insert(part.map((p) => accountRow(p.x, p.domain))).select("id,brand_id,name_key,city_key");
      if (error?.code === "23505") {
        // Someone added one of these at the same moment: fall back to row by row for this chunk.
        for (const p of part) { results[p.i] = await addOne(p.x); }
        continue;
      }
      fail(error);
      const ids = new Map((data ?? []).map((r: any) => [`${r.brand_id}|${r.name_key}|${r.city_key}`, r.id as string]));
      const idOf = (p: { x: LeadInput }) => ids.get(`${p.x.brand_id}|${nameKey(p.x.company)}|${cityKey(p.x.city)}`)!;
      try {
        const cs = part.filter((p) => hasContact(p.x)).map((p) => contactRow(p.x, idOf(p)));
        if (cs.length) fail((await db().from("sales_contacts").insert(cs)).error);
        fail((await db().from("sales_opportunities").insert(part.map((p) => oppRow(p.x, idOf(p))))).error);
        fail((await db().from("sales_activities").insert(part.map((p) => actRow(p.x, idOf(p))))).error);
      } catch (e) {
        // Remove this chunk's businesses (their rows cascade) so the same file can be imported again.
        for (const id of ids.values()) await db().from("sales_accounts").delete().eq("id", id);
        throw e;
      }
      for (const p of part) results[p.i] = "added";
    }
    return { results, stopped: false };
  }
  // Single add that bypasses the in-memory memory update done above (used only by the race fallback).
  const addOne = async (x: LeadInput): Promise<AddResult> => {
    const { data: acc, error } = await db().from("sales_accounts").insert(accountRow(x, ownDomain(domainOf(x.website)))).select("id").single();
    if (error?.code === "23505") return "duplicate";
    fail(error);
    const id = acc!.id as string;
    try {
      if (hasContact(x)) fail((await db().from("sales_contacts").insert(contactRow(x, id))).error);
      fail((await db().from("sales_opportunities").insert(oppRow(x, id))).error);
      fail((await db().from("sales_activities").insert(actRow(x, id))).error);
    } catch (e) { await db().from("sales_accounts").delete().eq("id", id); throw e; }
    return "added";
  };
  return { add, addMany, accounts };
}

export type ContactInput = { name: string; role: string; email: string | null; phone: string | null; basis: string };

// Manual "Add contact" on a business: same opt-out check as the finder and the CSV import (email, phone, and the email's company
// domain), and an exact duplicate email or phone on the same business is skipped.
export async function addManualContact(accountId: string, c: ContactInput): Promise<"added" | "suppressed" | "duplicate"> {
  const blocks = await listSuppressions();
  if (isSuppressed({ company: "", emails: [c.email], phones: [c.phone] }, blocks)) return "suppressed";
  const { data, error } = await db().from("sales_contacts").select("email,phone").eq("account_id", accountId);
  fail(error);
  if ((data ?? []).some((x: { email: string | null; phone: string | null }) => (c.email && x.email === c.email) || (c.phone && x.phone === c.phone))) return "duplicate";
  fail((await db().from("sales_contacts").insert({ account_id: accountId, ...c })).error);
  return "added";
}

// Creates the run row. The unique index allows one running search per segment.
export async function startRun(segmentId: string, count: number): Promise<{ runId: string } | { error: string }> {
  if (!cfg.anthropicKey) return { error: "ANTHROPIC_API_KEY is not set in Vercel." };
  fail((await db().from("sales_finder_runs").update({ status: "error", error: "Timed out", finished_at: new Date().toISOString() })
    .eq("status", "running").lt("started_at", new Date(Date.now() - STALE_MS).toISOString())).error);
  const dayStart = new Date(`${todayIst()}T00:00:00+05:30`).toISOString();
  const { count: today, error: e1 } = await db().from("sales_finder_runs").select("id", { count: "exact", head: true }).gte("started_at", dayStart);
  fail(e1);
  if ((today ?? 0) >= MAX_RUNS_PER_DAY) return { error: `Daily limit of ${MAX_RUNS_PER_DAY} searches reached (cost guard). Try again tomorrow.` };
  const { data, error } = await db().from("sales_finder_runs")
    .insert({ segment_id: segmentId, requested: Math.max(1, Math.min(MAX_PER_RUN, count)) }).select("id").single();
  if (error?.code === "23505") return { error: "A search for this sector and city is already running." };
  fail(error);
  return { runId: data!.id as string };
}

export async function executeRun(runId: string) {
  const done = (row: Record<string, unknown>) => db().from("sales_finder_runs").update({ ...row, finished_at: new Date().toISOString() }).eq("id", runId);
  try {
    const { data: run, error } = await db().from("sales_finder_runs").select("requested,segment_id").eq("id", runId).single();
    fail(error);
    const seg = (await listSegments()).find((s) => s.id === run!.segment_id);
    if (!seg) throw new Error("Sector and city not found");
    const book = await leadBook();
    const exclude = book.accounts.filter((a) => a.brand_id === seg.brand_id && a.city_key === cityKey(seg.city)).map((a) => a.company).slice(-200);
    const p = buildPrompt({ ...seg, count: run!.requested, exclude, signal: seg.signal });
    const ai = await searchWithClaude({ key: cfg.anthropicKey, model: cfg.claudeModel, ...p });
    const raw = readJson(ai.text);
    const { ok, rejected } = checkProspects(raw, ai.urls, run!.requested, seg.signal);
    // Own-site check for every prospect with a website (about 10 small page reads). weak_seo keeps only sites that need work.
    const checked = await Promise.all(ok.map(async (x) => ({ x, seen: await seenOnPage(x), audit: x.website ? await auditSite(x.website) : null })));

    let added = 0, duplicates = 0, suppressed = 0;
    for (const { x, seen, audit } of checked) {
      const good = audit && isAudit(audit) ? audit : null;
      const need = needFromSignal(seg.signal, { need: x.need, hasSite: !!x.website, rating: x.rating, reviews: x.review_count, siteScore: good?.score ?? null, auditFailed: !!audit && !good });
      if (seg.signal !== "any" && need === 0) { rejected.push({ company: x.company, why: seg.signal === "weak_seo" ? `site already well set up (score ${good?.score})` : "signal not met" }); continue; }
      const note = seg.signal === "no_website" ? `No website found. Rating ${x.rating} from ${x.review_count ?? "?"} ratings (${x.review_source}). ${x.evidence}`
        : seg.signal === "weak_seo" && good ? `Site search score ${good.score}/100: ${good.issues.slice(0, 3).join("; ") || "no issues"}. ${x.evidence}`
        : seg.signal === "weak_seo" && audit && !good ? `Site could not be checked (${(audit as { error: string }).error}). ${x.evidence}` : x.evidence;
      const r = await book.add({
        brand_id: seg.brand_id, offer: seg.offer, segment_id: seg.id, company: x.company, sector: seg.sector, city: seg.city,
        website: x.website, source_url: x.source_url, source_note: x.source_url, captured_on: todayIst(), added_by: "finder",
        need, evidence: note,
        signals: { rating: x.rating, review_count: x.review_count, review_source: x.review_source, site_score: good?.score ?? null, site_audit: good },
        // "Verified" means every contact we hold for them was found on the page.
        contact: { name: x.contact_name, role: x.contact_role, email: x.email, phone: x.phone, verified: !!(x.email || x.phone) && (!x.email || seen.email) && (!x.phone || seen.phone) },
      });
      if (r === "added") added++; else if (r === "duplicate") duplicates++; else suppressed++;
    }
    fail((await done({ status: "done", found: raw.length, added, duplicates, suppressed, rejected, searches: ai.searches })).error);
  } catch (e) {
    await done({ status: "error", error: (e instanceof Error ? e.message : String(e)).slice(0, 500) });
  }
}

// Suggests sectors for an offer and city. Runs while the page waits (about a minute). Replaces earlier ideas for the same offer and city.
export async function suggestSectors(brandId: string, offer: string, city: string, country: string): Promise<{ added: number } | { error: string }> {
  if (!cfg.anthropicKey) return { error: "ANTHROPIC_API_KEY is not set in Vercel." };
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count, error: e0 } = await db().from("sales_sector_ideas").select("id", { count: "exact", head: true })
    .eq("brand_id", brandId).ilike("offer", offer).ilike("city", city).gte("created_at", since);
  fail(e0);
  if (count) return { error: "Sectors for this offer and city were suggested in the last 10 minutes. See the list below." };
  const have = (await listSegments()).filter((s) => cityKey(s.city) === cityKey(city)).map((s) => s.sector);
  const p = buildSectorPrompt({ offer, city, country, have });
  const ai = await searchWithClaude({ key: cfg.anthropicKey, model: cfg.claudeModel, ...p, maxSearches: 5, timeoutMs: 200_000 });
  const ideas = checkSectors(readJson(ai.text, "sectors"), ai.urls);
  if (!ideas.length) return { error: "No sector came back with a usable source. Try again, or add a sector yourself." };
  fail((await db().from("sales_sector_ideas").delete().eq("brand_id", brandId).ilike("offer", offer).ilike("city", city)).error);
  fail((await db().from("sales_sector_ideas").insert(ideas.map((i) => ({ ...i, brand_id: brandId, offer, city, country })))).error);
  return { added: ideas.length };
}
