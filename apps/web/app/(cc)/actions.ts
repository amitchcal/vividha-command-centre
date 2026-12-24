"use server";
// All Command Centre writes. Each action re-checks sign-in, scopes to the active brand and writes an audit row.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isSignedIn } from "@/lib/auth";
import { BRAND_COOKIE, currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { agentDivisions } from "@/lib/divisions";
import { canApproveDivision, currentUser } from "@/lib/session";
import { callAgent, CHANNELS, PUBLISHABLE, publisherFor, TYPES, type Channel } from "@/lib/publish";
import { sendProof } from "@/lib/proof";
import { addSubscriber as addSub } from "@/lib/subscribe";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function guard() {
  if (!(await isSignedIn())) redirect("/login");
  return currentBrand();
}

async function audit(brand: string, action: string, entity: string, entityId: string | null, details: Record<string, unknown> = {}) {
  await db().from("audit_log").insert({ brand_id: brand, actor: "ceo", action, entity, entity_id: entityId, details });
}

// Role check (US-25): the CEO approves everything; a department head only their own department. Manual posts belong to Marketing.
async function mayApprove(agentId: string | null) {
  const div = agentId ? (await agentDivisions())[agentId] ?? "marketing" : "marketing";
  return canApproveDivision(await currentUser(), div);
}

const back = (path: string, msg: string, kind: "ok" | "err" = "ok"): never =>
  redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(msg)}`);

function parseTags(raw: string) {
  return [...new Set(raw.split(/[\s,]+/).map((t) => t.replace(/^#/, "").trim()).filter(Boolean))].slice(0, 30);
}

function parseMedia(raw: string) {
  return raw.split(/\n+/).map((u) => u.trim()).filter((u) => /^https:\/\//i.test(u)).map((url) => ({
    url, kind: /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url) ? "video" : "image",
  }));
}

// IST datetime-local ("2026-12-10T18:30") to ISO.
function istToIso(v: string) {
  if (!v) return null;
  const d = new Date(`${v}:00+05:30`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export async function switchBrand(f: FormData) {
  await guard();
  const b = s(f, "brand");
  if (/^[a-z0-9_]+$/.test(b)) (await cookies()).set(BRAND_COOKIE, b, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

function readItem(f: FormData) {
  const channel = s(f, "channel") as Channel;
  const type = s(f, "type");
  if (!CHANNELS.includes(channel)) throw new Error("Pick a channel");
  if (!(TYPES as readonly string[]).includes(type)) throw new Error("Pick a content type");
  const title = s(f, "title").slice(0, 300) || null;
  const body = s(f, "body").slice(0, 20000) || null;
  if (!title && !body) throw new Error("Add a title or a caption");
  return {
    channel, type, title, body,
    pillar: s(f, "pillar") || null,
    hashtags: parseTags(s(f, "hashtags")),
    media_refs: parseMedia(s(f, "media")),
    scheduled_at: istToIso(s(f, "scheduled_at")),
  };
}

export async function createContent(f: FormData) {
  const brand = await guard();
  let fields;
  try { fields = readItem(f); } catch (e) { return back("/content/new", (e as Error).message, "err"); }
  const status = ["draft", "needs_approval", "scheduled"].includes(s(f, "status")) ? s(f, "status") : "draft";
  const { data, error } = await db().from("content_items").insert({ ...fields, brand_id: brand, status }).select("id").single();
  if (error) return back("/content/new", error.message, "err");
  await audit(brand, "create", "content_item", data.id, { channel: fields.channel, status });
  back(`/content/${data.id}`, "Post saved");
}

export async function updateContent(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/content", "Bad id", "err");
  let fields;
  try { fields = readItem(f); } catch (e) { return back(`/content/${id}`, (e as Error).message, "err"); }
  const { data, error } = await db().from("content_items").update(fields).eq("id", id).eq("brand_id", brand)
    .not("status", "in", "(publishing,published)").select("id, version").maybeSingle();
  if (error) return back(`/content/${id}`, error.message, "err");
  if (!data) return back(`/content/${id}`, "This post can no longer be edited (publishing or published).", "err");
  await db().from("content_items").update({ version: data.version + 1 }).eq("id", id);
  await audit(brand, "edit", "content_item", id, {});
  back(`/content/${id}`, "Changes saved");
}

export async function setStatus(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  const to = s(f, "to");
  if (!UUID.test(id)) return back("/content", "Bad id", "err");
  const from: Record<string, string[]> = {
    needs_approval: ["idea", "draft", "rejected"],
    draft: ["idea", "needs_approval", "rejected", "scheduled", "approved"],
  };
  if (!from[to]) return back(`/content/${id}`, "Not allowed", "err");
  const { data, error } = await db().from("content_items").update({ status: to }).eq("id", id).eq("brand_id", brand)
    .in("status", from[to]).select("id").maybeSingle();
  if (error || !data) return back(`/content/${id}`, error?.message || "Status could not change from its current state", "err");
  await audit(brand, "status", "content_item", id, { to });
  back(`/content/${id}`, to === "draft" ? "Moved back to draft" : "Sent for approval");
}

// Approve = ready to publish ("scheduled"); internal briefs and landing pages go live at once. US-03.
// decide_item writes the status, the approval row and the audit row in one transaction.
// After an approval: emails go straight to their action (send from the brand mailbox, or a Brevo draft),
// the same as approving on Telegram. Other channels wait for "Publish now" or their schedule.
async function followThrough(item: { id: string; brand_id: string; channel: string; type: string; agent_id?: string | null }) {
  if (item.channel !== "email" || !["outreach_email", "reply", "newsletter"].includes(item.type)) return null;
  const pub = publisherFor(item.channel, item.type);
  if (!pub?.live) return null;
  const r = await callAgent(pub.path, { brand_id: item.brand_id, content_item_id: item.id, agent_id: item.agent_id ?? undefined });
  await audit(item.brand_id, "publish_requested", "content_item", item.id, { agent: pub.agent, ok: r.ok, note: r.note, via: "approval" });
  return r;
}

// Pending-actions panel (US-22): approve or reject any brand's item without opening it. Called from the client after the undo window.
export async function quickDecide(id: string, decision: "approved" | "rejected", reason?: string): Promise<{ ok: boolean; msg: string }> {
  if (!(await isSignedIn())) return { ok: false, msg: "Signed out. Sign in again." };
  if (!UUID.test(id) || !["approved", "rejected"].includes(decision)) return { ok: false, msg: "Bad request" };
  const { data: item } = await db().from("content_items").select("id,brand_id,channel,type,agent_id").eq("id", id).maybeSingle();
  if (!item) return { ok: false, msg: "Item not found" };
  if (!(await mayApprove(item.agent_id))) return { ok: false, msg: "Only the head of this department or the CEO can decide this" };
  const why = (reason ?? "").trim().slice(0, 1000) || (decision === "rejected" ? "Rejected from the dashboard" : null);
  const { data, error } = await db().rpc("decide_item", { p_item: id, p_decision: decision, p_via: "web", p_reason: why });
  if (error || !data) return { ok: false, msg: error?.message || "Already decided" };
  let msg = decision === "rejected" ? "Rejected" : (data as { status: string }).status === "published" ? "Approved: live now" : "Approved";
  if (decision === "approved") {
    const r = await followThrough(item);
    if (r) msg = r.ok ? (item.type === "newsletter" ? "Approved: Brevo draft on its way" : "Approved: sending now") : `Approved, but: ${r.note}`;
  }
  revalidatePath("/", "layout");
  return { ok: true, msg };
}

// Internal reports are read, not decided (UX review M2). Stored as an approval so Telegram and history agree.
export async function markRead(id: string): Promise<{ ok: boolean }> {
  if (!(await isSignedIn())) return { ok: false };
  if (!UUID.test(id)) return { ok: false };
  const { data: item } = await db().from("content_items").select("id,channel,agent_id").eq("id", id).maybeSingle();
  if (!item || item.channel !== "internal" || !(await mayApprove(item.agent_id))) return { ok: false };
  const { data, error } = await db().rpc("decide_item", { p_item: id, p_decision: "approved", p_via: "web", p_reason: "Read" });
  revalidatePath("/", "layout");
  return { ok: !error && !!data };
}

// "Send now" for scheduled jobs (US-27): the weekly report and the competitor brief, for the open unit.
const SEND_NOW: Record<string, { path: string; agent: string }> = {
  weekly_report: { path: "feed-weekly-report", agent: "AG-11" },
  competitor_brief: { path: "feed-competitors", agent: "AG-13" },
};
export async function sendNow(job: string): Promise<{ ok: boolean; note: string }> {
  if (!(await isSignedIn())) return { ok: false, note: "Please sign in again." };
  const j = SEND_NOW[job];
  if (!j) return { ok: false, note: "Unknown job" };
  if (!(await mayApprove(j.agent))) return { ok: false, note: "Only the head of this department or the CEO can run this." };
  const brand = await currentBrand();
  const r = await callAgent(j.path, { brand_id: brand });
  if (r.ok) await audit(brand, "send_now", "job", job, { agent: j.agent });
  return r;
}

export async function decide(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  const decision = s(f, "decision");
  const reason = s(f, "reason").slice(0, 1000) || null;
  if (!UUID.test(id) || !["approved", "rejected"].includes(decision)) return back("/content", "Bad request", "err");
  if (decision === "rejected" && !reason) return back(`/content/${id}`, "Give a short reason for rejecting", "err");
  const { data: own } = await db().from("content_items").select("id,agent_id").eq("id", id).eq("brand_id", brand).maybeSingle();
  if (!own) return back("/content", "Post not found for this brand", "err");
  if (!(await mayApprove(own.agent_id))) return back(`/content/${id}`, "Only the head of this department or the CEO can decide this", "err");
  const { data, error } = await db().rpc("decide_item", { p_item: id, p_decision: decision, p_via: "web", p_reason: reason });
  if (error || !data) return back(`/content/${id}`, error?.message || "This post is not waiting for a decision", "err");
  const st = (data as { status: string }).status;
  const ret = s(f, "back").startsWith(`/content/${id}`) ? s(f, "back") : `/content/${id}`;
  if (decision === "approved") {
    const { data: item } = await db().from("content_items").select("id,brand_id,channel,type,agent_id").eq("id", id).maybeSingle();
    const r = item ? await followThrough(item) : null;
    if (r) return back(ret, r.ok ? (item!.type === "newsletter" ? "Approved: sending to the list now" : "Approved: sending now") : `Approved, but: ${r.note}`, r.ok ? "ok" : "err");
  }
  back(ret, decision === "rejected" ? "Rejected" : st === "published" ? "Approved: live now" : "Approved: ready to publish");
}

// Deletes a draft, idea or rejected item for good (UX review M4: also used by the end-to-end test to clean up).
export async function deleteItem(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/content", "Bad id", "err");
  const { data, error } = await db().from("content_items").delete().eq("id", id).eq("brand_id", brand)
    .in("status", ["draft", "idea", "rejected"]).select("id,title").maybeSingle();
  if (error) return back(`/content/${id}`, error.message, "err");
  if (!data) return back(`/content/${id}`, "Only drafts, ideas and rejected items can be deleted", "err");
  await audit(brand, "delete", "content_item", id, { title: data.title });
  back("/content", "Deleted");
}

export async function publishNow(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/content", "Bad id", "err");
  const { data: item, error } = await db().from("content_items").select("id, channel, type, status, published_url").eq("id", id).eq("brand_id", brand).maybeSingle();
  if (error || !item) return back("/content", error?.message || "Post not found for this brand", "err");
  if (!PUBLISHABLE.has(item.status) || item.published_url) return back(`/content/${id}`, "Only posts that are Ready to publish or Failed can be published", "err");
  const pub = publisherFor(item.channel, item.type);
  if (!pub?.live) return back(`/content/${id}`, `The ${item.channel} publisher is not built yet`, "err");
  const r = await callAgent(pub.path, { brand_id: brand, content_item_id: id });
  await audit(brand, "publish_requested", "content_item", id, { agent: pub.agent, ok: r.ok, note: r.note });
  back(`/content/${id}`, r.note, r.ok ? "ok" : "err");
}

// Unsticks a failed or stuck post so it can be published again. Never touches a published post.
export async function resetItem(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/content", "Bad id", "err");
  const { data, error } = await db().from("content_items").update({ status: "scheduled", last_error: null })
    .eq("id", id).eq("brand_id", brand).in("status", ["failed", "publishing"]).is("published_url", null).select("id").maybeSingle();
  if (error || !data) return back(`/content/${id}`, error?.message || "Only failed or stuck posts can be reset", "err");
  await audit(brand, "reset", "content_item", id, {});
  back(`/content/${id}`, "Reset: ready to publish again");
}

export async function saveChannel(f: FormData) {
  const brand = await guard();
  const platform = s(f, "platform");
  const status = s(f, "status");
  const limit = s(f, "daily_limit");
  if (!["not_connected", "pending_approval", "limited", "connected", "error", "disabled"].includes(status)) return back("/channels", "Bad status", "err");
  const row = {
    brand_id: brand, platform,
    account_ref: s(f, "account_ref") || null,
    account_label: s(f, "account_label").slice(0, 120) || null,
    credential_name: s(f, "credential_name") || null,
    status,
    daily_limit: limit === "" ? null : Math.max(0, Math.min(100, parseInt(limit, 10) || 0)),
    auto_publish: f.get("auto_publish") === "on",
    quota_note: s(f, "quota_note").slice(0, 500) || null,
    composio_account_id: s(f, "composio_account_id") || null,
  };
  // Phase 3 safety: automatic posting needs a working Composio connection and a Connected status.
  if (row.composio_account_id && !/^[\w-]{4,80}$/.test(row.composio_account_id)) return back("/channels", "Composio connection ID looks wrong (copy it from Composio › Connected accounts)", "err");
  if (row.auto_publish && (status !== "connected" || !row.composio_account_id))
    return back("/channels", `${platform}: Auto-publish needs status Connected and a Composio connection ID`, "err");
  const { error } = await db().from("channels").upsert(row, { onConflict: "brand_id,platform" });
  if (error) return back("/channels", error.message, "err");
  await audit(brand, "channel_update", "channel", platform, { status, account_ref: row.account_ref });
  back("/channels", `${platform} saved`);
}

// Replaces the brand's competitor list (US-23). Rows with no link are dropped; links must be public http(s) pages.
export async function saveCompetitors(f: FormData) {
  const brand = await guard();
  const n = Math.min(60, parseInt(s(f, "count"), 10) || 0);
  const list: { name: string; url: string; tier: string; note?: string; active: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    if (f.get(`remove_${i}`) === "on") continue;
    const url = s(f, `url_${i}`);
    if (!url) continue;
    if (!/^https?:\/\/[^\s]+$/i.test(url)) return back("/competitors", `Row ${i + 1}: the link must start with https://`, "err");
    let name = s(f, `name_${i}`).slice(0, 80);
    if (!name) { try { name = new URL(url).hostname.replace(/^www\./, ""); } catch { name = url; } }
    const tier = ["direct", "mid-range", "aspirational", "watch"].includes(s(f, `tier_${i}`)) ? s(f, `tier_${i}`) : "mid-range";
    const note = s(f, `note_${i}`).slice(0, 200);
    list.push({ name, url, tier, ...(note ? { note } : {}), active: f.get(`active_${i}`) === "on" });
  }
  const { error, count } = await db().from("brand_profiles")
    .update({ competitors: list, updated_at: new Date().toISOString() }, { count: "exact" }).eq("brand_id", brand);
  if (error) return back("/competitors", error.message, "err");
  if (!count) return back("/competitors", "This brand has no profile row yet", "err");
  await audit(brand, "competitors_update", "brand_profile", brand, { total: list.length, tracked: list.filter((c) => c.active).length });
  back("/competitors", `Saved ${list.length} competitors (${list.filter((c) => c.active).length} tracked)`);
}

export async function toggleAgent(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  const enabled = s(f, "enabled") === "true";
  const { error } = await db().from("agents").update({ enabled }).eq("id", id);
  if (error) return back("/agents", error.message, "err");
  await audit(brand, enabled ? "agent_on" : "agent_off", "agent", id, {});
  back("/agents", `${id} ${enabled ? "switched on" : "switched off"}`);
}

// Called by the upload widget after the browser has sent the file straight to Supabase Storage.
export async function registerMedia(input: { path: string; mime: string; bytes: number }) {
  const brand = await guard();
  if (!input.path.startsWith(`${brand}/`)) throw new Error("Path outside this brand");
  const { cfg } = await import("@/lib/config");
  const url = `${cfg.supabaseUrl}/storage/v1/object/public/${cfg.mediaBucket}/${input.path}`;
  const kind = input.mime.startsWith("video/") ? "video" : "image";
  await db().from("media_assets").insert({ brand_id: brand, kind, storage_path: input.path, url, mime: input.mime, bytes: input.bytes, ai_generated: false });
  await audit(brand, "upload", "media_asset", input.path, { bytes: input.bytes });
  revalidatePath("/media");
  return { url, kind };
}

// Starts a writing agent through the Agent Runner (one n8n webhook for all writers). US-01, US-02.
export async function runAgent(f: FormData) {
  const brand = await guard();
  const agent = s(f, "agent").toUpperCase();
  const task = s(f, "task").slice(0, 4000);
  let payload: Record<string, unknown> = {};
  const raw = s(f, "payload");
  if (raw) { try { payload = JSON.parse(raw); } catch { payload = { note: raw.slice(0, 4000) }; } }
  if (!/^AG-\d{2}$/.test(agent) || task.length < 3) return back("/agents", "Pick an agent and describe the task", "err");
  const { data: a } = await db().from("agents").select("id,enabled,webhook_path,kind").eq("id", agent).maybeSingle();
  if (!a || !a.enabled) return back("/agents", `${agent} is missing or switched off`, "err");
  if (a.webhook_path !== "ag-run") return back("/agents", `${agent} is a publisher; publish from a post instead`, "err");
  const r = await callAgent("ag-run", { brand_id: brand, agent_id: agent, task, payload });
  await audit(brand, "agent_run_requested", "agent", agent, { task: task.slice(0, 200), ok: r.ok, note: r.note });
  back("/agents", r.ok ? `${agent} started. Its draft arrives in Pending actions for your approval.` : r.note, r.ok ? "ok" : "err");
}

// Week plan (US-29, W9): approve or reject a whole week in one step. Each item still gets its own approval row
// through decide_item, so history and audit read the same as single approvals. Nothing is posted here.
export async function decideWeek(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  const decision = s(f, "decision");
  if (!UUID.test(id) || !["approved", "rejected"].includes(decision)) return back("/week", "Bad request", "err");
  const path = `/week/${id}`;
  if (!(await mayApprove("AG-02"))) return back(path, "Only the Marketing head or the CEO can decide this", "err");
  // CEO, 20 Dec: decide the whole week, one day, or one item; the week stays in Pending until every item is decided.
  const day = Number(s(f, "day") || 0);
  const itemId = s(f, "item");
  const scope = UUID.test(itemId) ? "item" : day >= 1 && day <= 7 ? `day ${day}` : "week";
  const reason = s(f, "reason").slice(0, 1000) || (decision === "rejected" ? `Rejected from the week plan (${scope})` : null);
  let q = db().from("content_items").select("id").eq("week_plan_id", id).eq("brand_id", brand).eq("status", "needs_approval");
  if (scope === "item") q = q.eq("id", itemId); else if (scope !== "week") q = q.eq("plan_day", day);
  const { data: items } = await q;
  let done = 0;
  for (const it of items ?? []) {
    const { data } = await db().rpc("decide_item", { p_item: it.id, p_decision: decision, p_via: "web", p_reason: reason });
    if (data) done++;
  }
  const { data: rest } = await db().from("content_items").select("status").eq("week_plan_id", id).eq("brand_id", brand);
  const left = (rest ?? []).filter((r) => r.status === "needs_approval").length;
  const anyApproved = (rest ?? []).some((r) => ["approved", "scheduled", "publishing", "published"].includes(r.status));
  const planStatus = left ? "needs_approval" : anyApproved ? "approved" : "rejected";
  await db().from("week_plans").update({ status: planStatus, updated_at: new Date().toISOString() }).eq("id", id).eq("brand_id", brand);
  await audit(brand, `week_${decision}`, "week_plan", id, { items: done, scope, reason, left });
  revalidatePath("/", "layout");
  const what = decision === "approved" ? `Approved ${done} item(s) (${scope})` : `Rejected ${done} item(s) (${scope})`;
  back(path, left ? `${what}. ${left} still waiting for your approval.` : `${what}. Every item of this week is decided.`);
}

// Posting pack (US-29, W10): week 1 is posted by hand; this records the live link so History and reports see it.
export async function markPosted(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  const plan = s(f, "plan");
  const url = s(f, "url");
  const path = UUID.test(plan) ? `/week/${plan}` : "/week";
  if (!UUID.test(id)) return back(path, "Bad id", "err");
  if (url && !/^https:\/\/\S{4,500}$/.test(url)) return back(path, "The link must start with https://", "err");
  const { data, error } = await db().from("content_items")
    .update({ status: "published", published_at: new Date().toISOString(), published_url: url || null })
    .eq("id", id).eq("brand_id", brand).in("status", ["approved", "scheduled"]).select("id,channel,plan_day,week_plan_id").maybeSingle();
  if (error || !data) return back(path, error?.message || "Only an approved item can be marked as posted", "err");
  // The day's YouTube link goes into that day's LinkedIn draft, replacing the [YouTube link] placeholder.
  if (data.channel === "youtube" && url && data.week_plan_id) {
    const { data: li } = await db().from("content_items").select("id,body").eq("week_plan_id", data.week_plan_id)
      .eq("plan_day", data.plan_day).eq("channel", "linkedin_personal").maybeSingle();
    if (li?.body?.includes("[YouTube link]")) await db().from("content_items").update({ body: li.body.replaceAll("[YouTube link]", url) }).eq("id", li.id);
  }
  await audit(brand, "marked_posted", "content_item", id, { url: url || null, via: "posting_pack" });
  revalidatePath("/", "layout");
  back(path, "Marked as posted");
}

// P3-04: attach one uploaded video to every item of a week-plan day (YouTube, Instagram, Facebook, LinkedIn).
// Only this brand's own media bucket is accepted, and only items not yet posted are changed.
export async function attachDayVideo(input: { plan: string; day: number; url: string }): Promise<{ ok: boolean; count?: number; error?: string }> {
  const brand = await guard();
  const { cfg } = await import("@/lib/config");
  const prefix = `${cfg.supabaseUrl}/storage/v1/object/public/${cfg.mediaBucket}/${brand}/`;
  if (!UUID.test(input.plan) || !Number.isInteger(input.day) || input.day < 1 || input.day > 7) return { ok: false, error: "Bad plan or day" };
  if (!input.url.startsWith(prefix)) return { ok: false, error: "The video must be uploaded here first" };
  const ref = { kind: "video", url: input.url, path: input.url.slice(prefix.length - brand.length - 1), attached_at: new Date().toISOString() };
  const { data, error } = await db().from("content_items").update({ media_refs: [ref] })
    .eq("brand_id", brand).eq("week_plan_id", input.plan).eq("plan_day", input.day)
    .in("status", ["needs_approval", "approved", "scheduled", "failed"]).select("id");
  if (error) return { ok: false, error: error.message };
  await db().from("media_assets").update({ meta: { week_plan_id: input.plan, plan_day: input.day } }).eq("brand_id", brand).eq("url", input.url);
  // CEO, 20 Dec: the video itself must be watched and approved. Attaching (or replacing) a video sends that day's
  // video posts back to the approval queue; nothing with a new video posts until it is approved again.
  const { data: back2 } = await db().from("content_items").update({ status: "needs_approval", publish_attempts: 0, last_error: null })
    .eq("brand_id", brand).eq("week_plan_id", input.plan).eq("plan_day", input.day)
    .in("channel", ["youtube", "instagram", "facebook"]).in("status", ["approved", "scheduled", "failed"]).select("id");
  if (back2?.length) await db().from("week_plans").update({ status: "needs_approval", updated_at: new Date().toISOString() }).eq("id", input.plan).eq("brand_id", brand);
  await audit(brand, "day_video_attached", "week_plan", input.plan, { day: input.day, items: data?.length ?? 0, back_to_approval: back2?.length ?? 0 });
  revalidatePath(`/week/${input.plan}`);
  return { ok: true, count: data?.length ?? 0 };
}

// Newsletter review (CEO, 20 Dec): mail the CEO a proof of the issue exactly as readers will get it.
export async function emailProof(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/content", "Bad id", "err");
  const { data: own } = await db().from("content_items").select("id").eq("id", id).eq("brand_id", brand).maybeSingle();
  if (!own) return back("/content", "Newsletter not found for this brand", "err");
  const r = await sendProof(id, { force: true });
  await audit(brand, "proof_sent", "content_item", id, { ok: r.ok, note: r.note });
  back(`/content/${id}/preview`, r.note, r.ok ? "ok" : "err");
}

// Newsletter review: record what should change (look or content); the issue stays waiting for approval.
export async function requestChanges(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  const text = s(f, "text").slice(0, 2000);
  if (!UUID.test(id) || !text) return back(`/content/${id}/preview`, "Write what should change", "err");
  const { data: item } = await db().from("content_items").select("id,meta").eq("id", id).eq("brand_id", brand).maybeSingle();
  if (!item) return back("/content", "Newsletter not found for this brand", "err");
  const comments = [...(Array.isArray(item.meta?.review_comments) ? item.meta.review_comments : []), { at: new Date().toISOString(), text }];
  await db().from("content_items").update({ meta: { ...(item.meta ?? {}), review_comments: comments } }).eq("id", id);
  await audit(brand, "changes_requested", "content_item", id, { text });
  back(`/content/${id}/preview`, "Saved. Tell Claude to apply the change requests, then review again.");
}

// Week plan: cancel the days that have not been posted (e.g. a trial plan overlapping the next one).
export async function cancelWeekRest(f: FormData) {
  const brand = await guard();
  const id = s(f, "id");
  if (!UUID.test(id)) return back("/week", "Bad id", "err");
  const path = `/week/${id}`;
  if (!(await mayApprove("AG-02"))) return back(path, "Only the Marketing head or the CEO can do this", "err");
  const { data, error } = await db().from("content_items").update({ status: "rejected", last_error: "Cancelled with the rest of the week" })
    .eq("week_plan_id", id).eq("brand_id", brand).in("status", ["needs_approval", "approved", "scheduled"]).select("id");
  if (error) return back(path, error.message, "err");
  await db().from("week_plans").update({ status: "done", updated_at: new Date().toISOString() }).eq("id", id).eq("brand_id", brand);
  await audit(brand, "week_cancelled", "week_plan", id, { items: data?.length ?? 0 });
  revalidatePath("/", "layout");
  back(path, `Cancelled ${data?.length ?? 0} items that were not posted`);
}

// Subscribers (CEO, 20 Dec): add someone who agreed by message or phone; same list, welcome email and consent record.
export async function addSubscriber(f: FormData) {
  const brand = await guard();
  const note = s(f, "note").slice(0, 200);
  if (!note) return back("/subscribers", "Say how they agreed, e.g. 'WhatsApp to Amit, 19 Dec'", "err");
  const r = await addSub({ brand, email: s(f, "email"), firstName: s(f, "first_name"), role: s(f, "role"), consent: true,
    source: "added_by_ceo", consentText: `Agreed to receive AI brief this week (${note}); added by Amit Chakraborty.` });
  await audit(brand, "subscriber_added", "newsletter_subscriber", null, { email: s(f, "email"), ok: r.ok, note: r.message });
  revalidatePath("/subscribers");
  back("/subscribers", r.already ? "Already on the list" : r.message, r.ok ? "ok" : "err");
}

// Unsubscribe record (CEO, 24 Dec): sync now instead of waiting for the 6-hourly run.
export async function syncUnsubscribesNow() {
  await guard();
  const { syncUnsubscribes } = await import("@/lib/unsubSync");
  const r = await syncUnsubscribes();
  if (!r.ok) return back("/subscribers", `Could not check Brevo: ${r.note ?? "unknown error"}`, "err");
  return back("/subscribers", `Checked ${r.checked} contacts: ${r.newlyLeft} newly unsubscribed, ${r.back} rejoined.`, "ok");
}
