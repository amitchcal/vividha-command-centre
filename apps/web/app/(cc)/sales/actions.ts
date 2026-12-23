"use server";
// Sales writes (phase 1). Each action re-checks sign-in and role, and writes an audit row. Nothing here contacts anyone.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { db } from "@/lib/db";
import { canApproveDivision, currentUser } from "@/lib/session";
import { isStage, normEmail, normPhone, readCsvLeads, STAGE_LABEL, suppressionValue, todayIst, webUrl } from "@/lib/salesRules";
import { addManualContact, executeRun, leadBook, listSegments, startRun, suggestSectors as runSuggest } from "@/lib/salesStore";
import { testWebSearch } from "@/lib/salesFinder";
import { decideDraft, draftOutreach, editDraft, markSent } from "@/lib/salesOutreach";
import { cfg } from "@/lib/config";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (f: FormData, k: string, n = 500) => String(f.get(k) ?? "").trim().slice(0, n);
const back = (path: string, msg: string, kind: "ok" | "err" = "ok"): never =>
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);

async function guard() {
  if (!(await isSignedIn())) redirect("/login");
  if (!canApproveDivision(await currentUser(), "sales")) redirect("/");
}
async function audit(brand: string | null, action: string, entity: string, entityId: string | null, details: Record<string, unknown> = {}) {
  await db().from("audit_log").insert({ brand_id: brand, actor: "ceo", action, entity, entity_id: entityId, details });
}

export async function saveSegment(f: FormData) {
  await guard();
  const row = {
    brand_id: s(f, "brand_id"), offer: s(f, "offer", 120), sector: s(f, "sector", 120), city: s(f, "city", 80),
    country: s(f, "country", 60) || "India", ideal: s(f, "ideal", 600),
    signal: ["no_website", "weak_seo"].includes(s(f, "signal")) ? s(f, "signal") : "any",
  };
  if (!row.brand_id || !row.offer || !row.sector || !row.city) return back("/sales/finder", "Give the unit, offer, sector and city", "err");
  const id = s(f, "id");
  const q = UUID.test(id)
    ? db().from("sales_segments").update(row).eq("id", id).select("id").maybeSingle()
    : db().from("sales_segments").insert(row).select("id").maybeSingle();
  const { data, error } = await q;
  if (error || !data) return back("/sales/finder", error?.code === "23505" ? "That offer, sector and city already exists" : error?.message ?? "Not saved", "err");
  await audit(row.brand_id, UUID.test(id) ? "sales_segment_edit" : "sales_segment_add", "sales_segment", data.id, { sector: row.sector, city: row.city });
  back("/sales/finder", "Saved");
}

export async function setSegmentStatus(f: FormData) {
  await guard();
  const id = s(f, "id");
  const status = s(f, "status") === "paused" ? "paused" : "active";
  if (!UUID.test(id)) return back("/sales/finder", "Bad request", "err");
  const { error } = await db().from("sales_segments").update({ status }).eq("id", id);
  if (error) return back("/sales/finder", error.message, "err");
  await audit(null, "sales_segment_status", "sales_segment", id, { status });
  back("/sales/finder", status === "paused" ? "Paused" : "Resumed");
}

// Starts AG-17 and returns at once; the search carries on in the background and the page shows its progress.
export async function findProspects(f: FormData) {
  await guard();
  const id = s(f, "id");
  const seg = UUID.test(id) ? (await listSegments()).find((x) => x.id === id) : undefined;
  if (!seg) return back("/sales/finder", "Sector and city not found", "err");
  if (seg.status !== "active") return back("/sales/finder", "Resume this sector and city first", "err");
  const { data: agent } = await db().from("agents").select("enabled").eq("id", "AG-17").maybeSingle();
  if (!agent?.enabled) return back("/sales/finder", "AG-17 Prospect Finder is switched off (Agents page)", "err");
  const r = await startRun(seg.id, Number(s(f, "count")) || 10);
  if ("error" in r) return back("/sales/finder", r.error, "err");
  await audit(seg.brand_id, "sales_find", "sales_segment", seg.id, { run: r.runId });
  after(() => executeRun(r.runId));
  back("/sales/finder", "Search started. It takes 1 to 4 minutes; reload this page to see the result.");
}

export async function importCsv(f: FormData) {
  const started = Date.now();
  await guard();
  const segId = s(f, "segment_id");
  const seg = UUID.test(segId) ? (await listSegments()).find((x) => x.id === segId) : undefined;
  if (!seg) return back("/sales/import", "Choose the offer, sector and city these rows belong to", "err");
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return back("/sales/import", "Choose a CSV file", "err");
  if (file.size > 800_000) return back("/sales/import", "The file is over 800 KB. Split it and import in parts.", "err");
  const { rows, problems } = readCsvLeads(await file.text());
  if (!rows.length) return back("/sales/import", problems.slice(0, 5).join(" · ") || "No rows found", "err");
  if (rows.length > 500) return back("/sales/import", "Import at most 500 rows at a time", "err");

  // Time budget: the page allows 300 s; stop at 220 s so the result can still be reported.
  const book = await leadBook();
  const inputs = rows.map((r) => ({
    brand_id: seg.brand_id, offer: seg.offer, segment_id: seg.id, company: r.company.slice(0, 120),
    sector: r.sector || seg.sector, city: r.city || seg.city, website: webUrl(r.website),
    source_url: /^https?:\/\//i.test(r.source) ? webUrl(r.source) : null, source_note: r.source.slice(0, 500), captured_on: r.date, added_by: "csv" as const,
    contact: { name: r.name.slice(0, 80), role: r.role.slice(0, 80), email: normEmail(r.email), phone: normPhone(r.phone), verified: false },
  }));
  const { results, stopped } = await book.addMany(inputs, { budgetMs: 220_000 - (Date.now() - started) });
  let added = 0, handled = 0;
  const dup: string[] = [], out: string[] = [];
  results.forEach((res, i) => {
    if (res === "pending") return;
    handled++;
    if (res === "added") added++; else (res === "duplicate" ? dup : out).push(`${rows[i].company} (row ${rows[i].line})`);
  });
  await audit(seg.brand_id, "sales_import", "sales_segment", seg.id, { rows: rows.length, handled, added, duplicates: dup.length, suppressed: out.length, skipped: problems.length, stopped });
  const list = (label: string, x: string[]) => (x.length ? ` ${x.length} ${label}: ${x.slice(0, 10).join(", ")}${x.length > 10 ? "…" : ""}.` : "");
  const tail = `Added ${added}.${list("duplicate(s)", dup)}${list("on the do-not-contact list", out)}${list("row(s) skipped", problems)}`;
  if (stopped) return back("/sales/import", `Imported ${handled} of ${rows.length}; import the same file again to continue. ${tail}`, "err");
  back("/sales/import", tail);
}

export async function saveOpportunity(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales", "Bad request", "err");
  const { data: o } = await db().from("sales_opportunities").select("account_id,brand_id,stage").eq("id", id).maybeSingle();
  if (!o) return back("/sales", "Not found", "err");
  const path = `/sales/${o.account_id}`;
  const stage = s(f, "stage");
  if (!isStage(stage)) return back(path, "Pick a stage", "err");
  const lost = s(f, "lost_reason", 300);
  if (stage === "lost" && !lost) return back(path, "Give the reason it was lost", "err");
  const value = s(f, "value_inr").replace(/[,\s₹]/g, "");
  if (value && !/^\d{1,10}(\.\d{1,2})?$/.test(value)) return back(path, "Value must be a number in rupees", "err");
  const on = s(f, "next_action_on");
  const { error } = await db().from("sales_opportunities").update({
    stage, lost_reason: lost || null, value_inr: value ? Number(value) : null,
    next_action: s(f, "next_action", 200) || null, next_action_on: /^\d{4}-\d{2}-\d{2}$/.test(on) ? on : null,
  }).eq("id", id);
  if (error) return back(path, error.message, "err");
  if (stage !== o.stage) await db().from("sales_activities").insert({ account_id: o.account_id, kind: "stage", note: `${STAGE_LABEL[o.stage as keyof typeof STAGE_LABEL]} → ${STAGE_LABEL[stage]}${stage === "lost" ? `: ${lost}` : ""}` });
  await audit(o.brand_id, "sales_opportunity", "sales_opportunity", id, { stage });
  back(path, "Saved");
}

export async function qualify(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales", "Bad request", "err");
  const { data: o, error } = await db().from("sales_opportunities").update({ stage: "qualified" }).eq("id", id).eq("stage", "found").select("account_id,brand_id").maybeSingle();
  if (error || !o) return back("/sales", error?.message ?? "Already moved", "err");
  await db().from("sales_activities").insert({ account_id: o.account_id, kind: "stage", note: "Found → Qualified" });
  await audit(o.brand_id, "sales_opportunity", "sales_opportunity", id, { stage: "qualified" });
  revalidatePath("/sales");
}

export async function addNote(f: FormData) {
  await guard();
  const id = s(f, "account_id");
  const note = s(f, "note", 2000);
  if (!UUID.test(id) || !note) return back(UUID.test(id) ? `/sales/${id}` : "/sales", "Write a note first", "err");
  const { error } = await db().from("sales_activities").insert({ account_id: id, kind: "note", note });
  back(`/sales/${id}`, error?.message ?? "Note added", error ? "err" : "ok");
}

export async function addContact(f: FormData) {
  await guard();
  const id = s(f, "account_id");
  if (!UUID.test(id)) return back("/sales", "Bad request", "err");
  const email = normEmail(s(f, "email")), phone = normPhone(s(f, "phone"));
  const basis = s(f, "basis", 300);
  if (!email && !phone) return back(`/sales/${id}`, "Give a valid email or phone", "err");
  if (!basis) return back(`/sales/${id}`, "Say where this contact came from", "err");
  const path = `/sales/${id}`;
  const r = await addManualContact(id, { name: s(f, "name", 80), role: s(f, "role", 80), email, phone, basis });
  if (r === "suppressed") return back(path, "This contact is on the do-not-contact list", "err");
  if (r === "duplicate") return back(path, "This email or phone is already saved on this business. Nothing added.");
  await audit(null, "sales_contact_add", "sales_account", id, {});
  back(path, "Contact added");
}

export async function addSuppression(f: FormData) {
  await guard();
  const kind = s(f, "kind");
  const value = suppressionValue(kind, s(f, "value", 200));
  if (!value) return back("/sales/optout", "That is not a usable email, phone, company domain or company name", "err");
  const { error } = await db().from("sales_suppressions").upsert({ kind, value, reason: s(f, "reason", 300) }, { onConflict: "kind,value", ignoreDuplicates: true });
  if (error) return back("/sales/optout", error.message, "err");
  await audit(null, "sales_optout_add", "sales_suppression", null, { kind });
  back("/sales/optout", "Added. They will not be found, imported or (later) written to.");
}

export async function removeSuppression(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales/optout", "Bad request", "err");
  const { error } = await db().from("sales_suppressions").delete().eq("id", id);
  if (error) return back("/sales/optout", error.message, "err");
  await audit(null, "sales_optout_remove", "sales_suppression", id, {});
  back("/sales/optout", "Removed from the list");
}

// One click on a business: block its name, website, emails and phones, and park it.
export async function doNotContact(f: FormData) {
  await guard();
  const id = s(f, "account_id");
  if (!UUID.test(id)) return back("/sales", "Bad request", "err");
  const [{ data: a }, { data: contacts }] = await Promise.all([
    db().from("sales_accounts").select("company,domain,brand_id").eq("id", id).maybeSingle(),
    db().from("sales_contacts").select("email,phone").eq("account_id", id),
  ]);
  if (!a) return back("/sales", "Not found", "err");
  const reason = s(f, "reason", 300) || `Asked not to be contacted (${todayIst()})`;
  const entries = [["company", a.company], ["domain", a.domain], ...(contacts ?? []).flatMap((c) => [["email", c.email], ["phone", c.phone]])]
    .filter(([, v]) => v).map(([kind, v]) => ({ kind: kind as string, value: suppressionValue(kind as string, v as string), reason }))
    .filter((e) => e.value);
  const { error } = await db().from("sales_suppressions").upsert(entries, { onConflict: "kind,value", ignoreDuplicates: true });
  if (error) return back(`/sales/${id}`, error.message, "err");
  await db().from("sales_opportunities").update({ stage: "parked", next_action: null, next_action_on: null }).eq("account_id", id).not("stage", "in", "(won,lost)");
  await db().from("sales_activities").insert({ account_id: id, kind: "optout", note: reason });
  await audit(a.brand_id, "sales_optout_add", "sales_account", id, {});
  back(`/sales/${id}`, "Marked do not contact");
}

export async function suggestSectors(f: FormData) {
  await guard();
  const brand = s(f, "brand_id"), offer = s(f, "offer", 120), city = s(f, "city", 80), country = s(f, "country", 60) || "India";
  if (!brand || !offer || !city) return back("/sales/finder", "Give the unit, offer and city", "err");
  let r;
  try { r = await runSuggest(brand, offer, city, country); } catch (e) { r = { error: e instanceof Error ? e.message : String(e) }; }
  if ("error" in r) return back("/sales/finder", r.error, "err");
  await audit(brand, "sales_sector_suggest", "sales_segment", null, { offer, city, ideas: r.added });
  back("/sales/finder", `${r.added} sectors suggested below. Add the ones you want to test.`);
}

export async function useIdea(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales/finder", "Bad request", "err");
  const { data: i } = await db().from("sales_sector_ideas").select("*").eq("id", id).maybeSingle();
  if (!i) return back("/sales/finder", "Suggestion not found", "err");
  const { data, error } = await db().from("sales_segments").insert({ brand_id: i.brand_id, offer: i.offer, sector: i.sector, city: i.city, country: i.country }).select("id").maybeSingle();
  if (error || !data) return back("/sales/finder", error?.code === "23505" ? "Already on your list" : error?.message ?? "Not saved", "err");
  await audit(i.brand_id, "sales_segment_add", "sales_segment", data.id, { sector: i.sector, city: i.city, from: "suggestion" });
  back("/sales/finder", `${i.sector} added. Press Find prospects on it.`);
}

// Removes a business and everything under it (contacts, history). For test data and mistakes. Opt-outs are kept.
export async function deleteAccount(f: FormData) {
  await guard();
  const id = s(f, "account_id");
  if (!UUID.test(id)) return back("/sales", "Bad request", "err");
  if (f.get("confirm") !== "yes") return back(`/sales/${id}`, "Tick the box to confirm the delete", "err");
  const { data, error } = await db().from("sales_accounts").delete().eq("id", id).select("company,brand_id").maybeSingle();
  if (error || !data) return back(`/sales/${id}`, error?.message ?? "Not found", "err");
  await audit(data.brand_id, "sales_account_delete", "sales_account", id, { company: data.company });
  back("/sales", `${data.company} deleted`);
}

// Removes a sector and city only when no business is attached to it.
export async function deleteSegment(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales/finder", "Bad request", "err");
  const { count } = await db().from("sales_accounts").select("id", { count: "exact", head: true }).eq("segment_id", id);
  if (count) return back("/sales/finder", `${count} businesses still belong to it. Delete them first, or pause it instead.`, "err");
  await db().from("sales_finder_runs").delete().eq("segment_id", id);
  const { error } = await db().from("sales_segments").delete().eq("id", id);
  if (error) return back("/sales/finder", error.message, "err");
  await audit(null, "sales_segment_delete", "sales_segment", id, {});
  back("/sales/finder", "Deleted");
}

// One cheap test call (one search) so you know before the first Find prospects whether web search is on for the key.
export async function checkWebSearch() {
  await guard();
  if (!cfg.anthropicKey) return back("/sales/finder", "ANTHROPIC_API_KEY is not set in Vercel.", "err");
  const r = await testWebSearch({ key: cfg.anthropicKey, model: cfg.claudeModel });
  if (!r.ok) return back("/sales/finder", r.message, "err");
  back("/sales/finder", "Web search is on");
}

// ---- Phase 2: signals and outreach drafts. Nothing here sends mail. ----

// The two small-business searches: well-rated with no website, and a website with weak search set-up. Offer and ideal can be edited after.
export async function addPresets(f: FormData) {
  await guard();
  const brand = s(f, "brand_id") || "consulting", city = s(f, "city", 80), country = s(f, "country", 60) || "India";
  if (!city) return back("/sales/finder", "Give the city", "err");
  const offer = s(f, "offer", 120) || "Website, search set-up and WhatsApp mini CRM";
  const rows = [
    { sector: "Well-rated local businesses with no website", signal: "no_website",
      ideal: "Established owner-run businesses (clinics, salons, jewellers, coaching centres, restaurants, repair and service firms) rated 4.0 or better with 20+ ratings, with full premises and steady customers, so they can pay." },
    { sector: "Established local businesses with a weak website", signal: "weak_seo",
      ideal: "Established owner-run businesses that can pay (steady customers, good ratings) whose own website is thin, slow to find or not set up for search." },
  ].map((r) => ({ ...r, brand_id: brand, offer, city, country }));
  let added = 0;
  for (const r of rows) {
    const { data, error } = await db().from("sales_segments").insert(r).select("id").maybeSingle();
    if (error && error.code !== "23505") return back("/sales/finder", error.message, "err");
    if (data) { added++; await audit(brand, "sales_segment_add", "sales_segment", data.id, { signal: r.signal, city }); }
  }
  back("/sales/finder", added ? `${added} search${added > 1 ? "es" : ""} added for ${city}. Press Find prospects on each.` : "Both already exist for this city and unit");
}

export async function draftEmail(f: FormData) {
  await guard();
  const id = s(f, "opportunity_id"), to = s(f, "back") === "followups" ? "/sales/followups" : "/sales/outreach";
  if (!UUID.test(id)) return back(to, "Bad request", "err");
  let r;
  try { r = await draftOutreach(id); } catch (e) { r = { error: e instanceof Error ? e.message : String(e) }; }
  if ("error" in r) return back(to, r.error, "err");
  await audit(null, "sales_draft", "sales_outreach_draft", r.id, { opportunity: id });
  back("/sales/outreach", "Draft written. Read it, edit if needed, then approve.");
}

export async function approveDraft(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales/outreach", "Bad request", "err");
  const r = await decideDraft(id, true);
  await audit(null, "sales_draft_" + r, "sales_outreach_draft", id, {});
  if (r === "suppressed") return back("/sales/outreach", "This business is on the do-not-contact list. The draft was rejected.", "err");
  if (r === "not_pending") return back("/sales/outreach", "That draft is no longer waiting", "err");
  back("/sales/outreach", "Approved. Copy it, send it from your mailbox, then press Mark sent.");
}

export async function rejectDraft(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales/outreach", "Bad request", "err");
  const r = await decideDraft(id, false, s(f, "reason", 300));
  await audit(null, "sales_draft_" + r, "sales_outreach_draft", id, {});
  back("/sales/outreach", r === "rejected" ? "Rejected. You can ask for a new draft." : "That draft is no longer waiting", r === "rejected" ? "ok" : "err");
}

export async function saveDraft(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales/outreach", "Bad request", "err");
  const r = await editDraft(id, s(f, "subject", 80), s(f, "body", 2000));
  if ("error" in r) return back("/sales/outreach", r.error, "err");
  await audit(null, "sales_draft_edit", "sales_outreach_draft", id, {});
  back("/sales/outreach", "Saved");
}

export async function markDraftSent(f: FormData) {
  await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/sales/outreach", "Bad request", "err");
  const r = await markSent(id);
  if ("error" in r) return back("/sales/outreach", r.error, "err");
  await audit(null, "sales_draft_sent_by_hand", "sales_outreach_draft", id, {});
  back("/sales/outreach", r.next ? `Marked sent. The next email is due ${r.next}; see Follow-ups.` : "Marked sent. That was the last email.");
}
