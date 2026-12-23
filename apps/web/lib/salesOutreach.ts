// Sales phase 2: AG-14 outreach drafts. Writes and stores drafts only. It cannot send: there is no mail call in this file.
// Flow: draft (pending) → CEO approves → CEO sends by hand from the mailbox → "Mark sent" → follow-up falls due.
// Writing rules reuse the OTK Vault `cold-email` skill (peer tone, one ask, short, plain text, new angle per follow-up, breakup last).
import { cfg } from "./config";
import { db } from "./db";
import { isSuppressed, todayIst } from "./salesRules";
import { listSuppressions } from "./salesStore";
import { checkDraft, buildDraftPrompt, FOLLOW_UP_GAPS, MAX_DRAFTS_PER_DAY, MAX_STEP, type Facts } from "./salesWriting";
export { checkDraft, buildDraftPrompt, footer, fullText, FOLLOW_UP_GAPS, MAX_DRAFTS_PER_DAY, MAX_STEP, type Facts } from "./salesWriting";


const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

// Plain Claude call, no tools, no web.
async function ask(system: string, user: string, f: typeof fetch = fetch): Promise<string> {
  const res = await f("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": cfg.anthropicKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: cfg.claudeModel, max_tokens: 700, system, messages: [{ role: "user", content: user }] }),
    signal: AbortSignal.timeout(60_000),
  });
  const body = await res.json().catch(() => null) as { content?: { type: string; text?: string }[]; error?: { message?: string } } | null;
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${body?.error?.message ?? "no detail"}`);
  return (body?.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
}

export type DraftRow = {
  id: string; opportunity_id: string; account_id: string; brand_id: string; step: number; to_email: string; subject: string; body: string;
  facts?: unknown; status: "pending" | "approved" | "rejected" | "sent_by_hand"; reject_reason: string | null; created_at: string; sent_at: string | null;
};

// Writes the next email for one opportunity. Refuses when it would be wrong to write: opt-out, no email, a draft already waiting,
// the follow-up is not due yet, all three emails already sent, or the daily limit is reached.
export async function draftOutreach(opportunityId: string, now = Date.now()): Promise<{ id: string } | { error: string }> {
  if (!cfg.anthropicKey) return { error: "ANTHROPIC_API_KEY is not set in Vercel." };
  const { data: o, error: e1 } = await db().from("sales_opportunities").select("id,account_id,brand_id,offer,stage,next_action_on").eq("id", opportunityId).maybeSingle();
  fail(e1);
  if (!o) return { error: "Opportunity not found." };
  if (!["found", "qualified", "contacted"].includes(o.stage)) return { error: "This lead has replied or is closed. No more emails." };
  const [{ data: a }, { data: contacts }, { data: drafts }, blocks] = await Promise.all([
    db().from("sales_accounts").select("company,city,sector,website,segment_id,rating,review_count,review_source,site_score,site_audit").eq("id", o.account_id).maybeSingle(),
    db().from("sales_contacts").select("id,name,role,email,phone").eq("account_id", o.account_id).order("created_at"),
    db().from("sales_outreach_drafts").select("id,step,status,subject").eq("opportunity_id", o.id),
    listSuppressions(),
  ]);
  if (!a) return { error: "Business not found." };
  const mine = (drafts ?? []) as { id: string; step: number; status: string; subject: string }[];
  if (mine.some((d) => d.status === "pending" || d.status === "approved")) return { error: "A draft for this lead is already waiting. Decide or send it first." };
  const sent = mine.filter((d) => d.status === "sent_by_hand");
  const step = (sent.length ? Math.max(...sent.map((d) => d.step)) : 0) + 1;
  if (step > MAX_STEP) return { error: "All three emails have been sent. Nothing more is drafted." };
  if (step > 1 && o.next_action_on && o.next_action_on > todayIst(now)) return { error: `The next email is due on ${o.next_action_on}.` };

  const people = (contacts ?? []) as { id: string; name: string; role: string; email: string | null; phone: string | null }[];
  if (isSuppressed({ company: a.company, website: a.website, emails: people.map((c) => c.email), phones: people.map((c) => c.phone) }, blocks))
    return { error: "This business is on the do-not-contact list." };
  const to = people.find((c) => c.email);
  if (!to) return { error: "No email address on this lead. Add a contact with an email first." };

  const dayStart = new Date(`${todayIst(now)}T00:00:00+05:30`).toISOString();
  const { count, error: e2 } = await db().from("sales_outreach_drafts").select("id", { count: "exact", head: true }).gte("created_at", dayStart);
  fail(e2);
  if ((count ?? 0) >= MAX_DRAFTS_PER_DAY) return { error: `Daily limit of ${MAX_DRAFTS_PER_DAY} drafts reached (cost guard). Try again tomorrow.` };

  const [{ data: seg }, { data: brand }, { data: first }] = await Promise.all([
    a.segment_id ? db().from("sales_segments").select("signal").eq("id", a.segment_id).maybeSingle() : Promise.resolve({ data: null }),
    db().from("brands").select("name").eq("id", o.brand_id).maybeSingle(),
    db().from("sales_activities").select("note").eq("account_id", o.account_id).eq("kind", "added").limit(1),
  ]);
  const unit = (brand as { name?: string } | null)?.name ?? o.brand_id;
  const audit = a.site_audit as { issues?: string[] } | null;
  const facts: Facts = {
    company: a.company, city: a.city, sector: a.sector, offer: o.offer, evidence: ((first ?? [])[0] as { note?: string } | undefined)?.note ?? "",
    signal: (seg as { signal?: string } | null)?.signal ?? "any", rating: a.rating ?? null, review_count: a.review_count ?? null, review_source: (a as { review_source?: string | null }).review_source ?? null,
    site_score: a.site_score ?? null, site_issues: audit?.issues ?? [], contact_name: to.name, contact_role: to.role, sender_unit: unit,
    earlier_subjects: mine.map((d) => d.subject),
  };
  const p = buildDraftPrompt(facts, step);
  let result = checkDraft(await ask(p.system, p.user), step);
  if (!result.ok) result = checkDraft(await ask(p.system, `${p.user}\n\nYour last attempt was refused: ${result.why} Write it again and fix that.`), step);
  if (!result.ok) return { error: `The draft did not pass the writing checks (${result.why}). Try again.` };

  const { data: row, error } = await db().from("sales_outreach_drafts").insert({
    opportunity_id: o.id, account_id: o.account_id, contact_id: to.id, brand_id: o.brand_id, step, to_email: to.email, subject: result.subject, body: result.body, facts,
  }).select("id").single();
  if (error?.code === "23505") return { error: "A draft for this lead is already waiting." };
  fail(error);
  return { id: row!.id as string };
}

async function recheck(d: { account_id: string; to_email: string }): Promise<boolean> {
  const [{ data: a }, blocks] = await Promise.all([db().from("sales_accounts").select("company,website").eq("id", d.account_id).maybeSingle(), listSuppressions()]);
  return !!a && !isSuppressed({ company: a.company, website: a.website, emails: [d.to_email] }, blocks);
}

export type Decision = "approved" | "rejected" | "suppressed" | "not_pending";

export async function decideDraft(id: string, approve: boolean, reason = ""): Promise<Decision> {
  const { data: d } = await db().from("sales_outreach_drafts").select("id,account_id,to_email,status").eq("id", id).maybeSingle();
  if (!d || d.status !== "pending") return "not_pending";
  const at = new Date().toISOString();
  if (approve && !(await recheck(d))) {
    fail((await db().from("sales_outreach_drafts").update({ status: "rejected", reject_reason: "On the do-not-contact list", decided_at: at }).eq("id", id)).error);
    return "suppressed";
  }
  fail((await db().from("sales_outreach_drafts").update(approve ? { status: "approved", decided_at: at } : { status: "rejected", reject_reason: reason || "Rejected", decided_at: at }).eq("id", id).eq("status", "pending")).error);
  return approve ? "approved" : "rejected";
}

// Edit before approving. The same writing checks apply.
export async function editDraft(id: string, subject: string, body: string): Promise<{ ok: true } | { error: string }> {
  const { data: d } = await db().from("sales_outreach_drafts").select("step,status").eq("id", id).maybeSingle();
  if (!d || d.status !== "pending") return { error: "Only a draft that is waiting can be edited." };
  const c = checkDraft(JSON.stringify({ subject, body }), d.step);
  if (!c.ok) return { error: c.why };
  fail((await db().from("sales_outreach_drafts").update({ subject: c.subject, body: c.body }).eq("id", id).eq("status", "pending")).error);
  return { ok: true };
}

// The CEO says the approved email was sent by hand. Moves the lead to Contacted and sets the date of the next email.
export async function markSent(id: string, now = Date.now()): Promise<{ ok: true; next: string | null } | { error: string }> {
  const { data: d } = await db().from("sales_outreach_drafts").select("id,account_id,opportunity_id,step,to_email,status").eq("id", id).maybeSingle();
  if (!d || d.status !== "approved") return { error: "Only an approved draft can be marked as sent." };
  if (!(await recheck(d))) return { error: "This business is now on the do-not-contact list. Do not send." };
  fail((await db().from("sales_outreach_drafts").update({ status: "sent_by_hand", sent_at: new Date(now).toISOString() }).eq("id", id).eq("status", "approved")).error);
  const gap = FOLLOW_UP_GAPS[d.step - 1];
  const next = gap ? new Date(new Date(`${todayIst(now)}T00:00:00Z`).getTime() + gap * 86_400_000).toISOString().slice(0, 10) : null;
  fail((await db().from("sales_opportunities").update({
    stage: "contacted", next_action: gap ? `Email ${d.step + 1} of 3 is due` : "Last email sent. Park if no reply in a week", next_action_on: gap ? next : new Date(new Date(`${todayIst(now)}T00:00:00Z`).getTime() + 7 * 86_400_000).toISOString().slice(0, 10),
  }).eq("id", d.opportunity_id).in("stage", ["found", "qualified", "contacted"])).error);
  await db().from("sales_activities").insert({ account_id: d.account_id, kind: "email", note: `Email ${d.step} of 3 sent by hand to ${d.to_email}`, actor: "ceo" });
  return { ok: true, next };
}
