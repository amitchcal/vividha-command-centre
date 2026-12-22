// Sales data access (server only). Every lead goes in through addLead, so duplicates and opt-outs are always checked.
import { cfg } from "./config";
import { db } from "./db";
import { buildPrompt, buildSectorPrompt, checkProspects, checkSectors, readJson, searchWithClaude, seenOnPage } from "./salesFinder";
import { cityKey, domainOf, isSuppressed, nameKey, ownDomain, scoreLead, todayIst, type Suppression } from "./salesRules";

export const MAX_PER_RUN = 15;
export const MAX_RUNS_PER_DAY = 25;   // cost guard: each run is up to 10 web searches plus one long reply
export const STALE_MS = 6 * 60_000;

export type Segment = { id: string; brand_id: string; offer: string; sector: string; city: string; country: string; ideal: string; status: "active" | "paused" };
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
  const { data, error } = await db().from("sales_segments").select("id,brand_id,offer,sector,city,country,ideal,status").order("status").order("sector");
  fail(error);
  return (data ?? []) as Segment[];
}

export const listSuppressions = () => all<Suppression & { id: string; reason: string; created_at: string }>("sales_suppressions", "id,kind,value,reason,created_at");

export type LeadInput = {
  brand_id: string; offer: string; segment_id: string | null; company: string; sector: string; city: string;
  website: string | null; source_url: string | null; source_note: string; captured_on: string; added_by: "finder" | "csv" | "manual";
  contact: { name: string; role: string; email: string | null; phone: string | null; verified: boolean };
  need?: number; evidence?: string;
};

// Loads what is needed to spot duplicates and opt-outs once per batch; add() keeps it up to date.
export async function leadBook() {
  const [accounts, contacts, blocks] = await Promise.all([
    all<{ id: string; company: string; name_key: string; city_key: string; city: string; domain: string | null }>("sales_accounts", "id,company,name_key,city_key,city,domain"),
    all<{ id: string; email: string | null; phone: string | null }>("sales_contacts", "id,email,phone"),
    listSuppressions(),
  ]);
  const names = new Set(accounts.map((a) => `${a.name_key}|${a.city_key}`));
  const domains = new Set(accounts.map((a) => a.domain).filter(Boolean));
  const emails = new Set(contacts.map((c) => c.email).filter(Boolean));
  const phones = new Set(contacts.map((c) => c.phone).filter(Boolean));

  async function add(x: LeadInput): Promise<"added" | "duplicate" | "suppressed"> {
    const { email, phone } = x.contact;
    if (isSuppressed({ company: x.company, website: x.website, emails: [email], phones: [phone] }, blocks)) return "suppressed";
    const key = `${nameKey(x.company)}|${cityKey(x.city)}`;
    const domain = ownDomain(domainOf(x.website));
    if (names.has(key) || (domain && domains.has(domain)) || (email && emails.has(email)) || (phone && phones.has(phone))) return "duplicate";

    const { data: acc, error } = await db().from("sales_accounts").insert({
      brand_id: x.brand_id, segment_id: x.segment_id, company: x.company, name_key: nameKey(x.company), sector: x.sector,
      city: x.city, city_key: cityKey(x.city), website: x.website, domain, source_url: x.source_url, source_note: x.source_note,
      captured_on: x.captured_on, added_by: x.added_by,
    }).select("id").single();
    if (error?.code === "23505") return "duplicate";
    fail(error);
    const id = acc!.id as string;
    // Not one transaction: if a later insert fails, remove the business (its rows cascade) so it can be added again.
    try {
      if (email || phone || x.contact.name) {
        fail((await db().from("sales_contacts").insert({
          account_id: id, ...x.contact, source_url: x.source_url,
          basis: `Business contact published for enquiries; source: ${x.source_note}`,
        })).error);
      }
      const s = scoreLead({ need: x.need, email: !!email, phone: !!phone, person: !!x.contact.name, verified: x.contact.verified });
      fail((await db().from("sales_opportunities").insert({ account_id: id, brand_id: x.brand_id, offer: x.offer, score: s.score, score_reasons: s.reasons })).error);
      fail((await db().from("sales_activities").insert({ account_id: id, kind: "added", actor: x.added_by === "finder" ? "AG-17" : "ceo", note: x.evidence || x.source_note })).error);
    } catch (e) {
      await db().from("sales_accounts").delete().eq("id", id);
      throw e;
    }
    names.add(key); if (domain) domains.add(domain); if (email) emails.add(email); if (phone) phones.add(phone);
    return "added";
  }
  return { add, accounts };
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
    const exclude = book.accounts.filter((a) => a.city_key === cityKey(seg.city)).map((a) => a.company).slice(-200);
    const p = buildPrompt({ ...seg, count: run!.requested, exclude });
    const ai = await searchWithClaude({ key: cfg.anthropicKey, model: cfg.claudeModel, ...p });
    const raw = readJson(ai.text);
    const { ok, rejected } = checkProspects(raw, ai.urls, run!.requested);
    const checked = await Promise.all(ok.map(async (x) => ({ x, seen: await seenOnPage(x) })));

    let added = 0, duplicates = 0, suppressed = 0;
    for (const { x, seen } of checked) {
      const r = await book.add({
        brand_id: seg.brand_id, offer: seg.offer, segment_id: seg.id, company: x.company, sector: seg.sector, city: seg.city,
        website: x.website, source_url: x.source_url, source_note: x.source_url, captured_on: todayIst(), added_by: "finder",
        need: x.need, evidence: x.evidence,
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
