// Pending actions across every brand and division (US-22): drafts waiting for approval, and failed publishes.
import { db } from "./db";
import { agentDivisions, listDivisions } from "./divisions";
import { canSeeBrand, canSeeDivision, currentUser } from "./session";

export type PendingRow = {
  id: string; division_id: string; kind: "approval" | "failed" | "week" | "sales"; href?: string; review?: boolean;
  division: string; brand: string; agent: string;
  what: string; preview: string; channel: string; type: string;
  requested_at: string; error: string | null;
};

export async function loadPending(limit = 50): Promise<PendingRow[]> {
  const [{ data: items }, { data: brands }, agentDiv, divisions, { data: agents }] = await Promise.all([
    db().from("content_items").select("id,brand_id,agent_id,channel,type,title,body,status,created_at,updated_at,last_error,week_plan_id,plan_day")
      // Week-plan drafts are approved as a week. A failed automatic post from a week plan shows here (P3), and so does a single
      // week item sent back for approval after the week was approved (for example when the day's video is attached).
      .in("status", ["needs_approval", "failed"]).neq("channel", "internal")
      .order("created_at", { ascending: true }).limit(limit),
    db().from("brands").select("id,name"),
    agentDivisions(),
    listDivisions(),
    db().from("agents").select("id,name"),
  ]);
  const brandName = Object.fromEntries((brands ?? []).map((b) => [b.id, b.name]));
  const divName = Object.fromEntries(divisions.map((d) => [d.id, d.name]));
  const agentName = Object.fromEntries((agents ?? []).map((a) => [a.id, a.name]));
  const firstLine = (s: string | null) => (s || "").split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 140) ?? "";

  const user = await currentUser();
  // A week plan shows as one row (US-29); its items are approved together on the week page.
  const { data: weeks } = await db().from("week_plans").select("id,brand_id,issue_date,start_date,created_at,topics").eq("status", "needs_approval");
  const weekRows: PendingRow[] = (weeks ?? []).filter((w) => canSeeBrand(user, w.brand_id) && canSeeDivision(user, "marketing")).map((w) => ({
    id: w.id, division_id: "marketing", kind: "week", href: `/week/${w.id}`, division: divName.marketing ?? "Marketing",
    brand: brandName[w.brand_id] ?? w.brand_id, agent: "AG-03 Video Producer, AG-02 Content Writer",
    what: `week plan · ${(w.topics as unknown[]).length} days from the ${w.issue_date} issue`,
    preview: `Week from ${w.start_date}: ${(w.topics as { title: string }[])[0]?.title ?? "seven topics"} …`,
    channel: "week", type: "week_plan", requested_at: w.created_at, error: null,
  }));
  // Sales outreach drafts wait on their own page (no marketing table is used); they show here so one inbox covers everything (D1).
  const { data: sd } = canSeeDivision(user, "sales")
    ? await db().from("sales_outreach_drafts").select("id,brand_id,step,subject,created_at,sales_accounts(company)").eq("status", "pending").order("created_at", { ascending: true }).limit(50)
    : { data: [] as { id: string; brand_id: string; step: number; subject: string; created_at: string; sales_accounts: { company: string } | { company: string }[] | null }[] };
  const salesRows: PendingRow[] = (sd ?? []).filter((d) => canSeeBrand(user, d.brand_id)).map((d) => ({
    id: d.id, division_id: "sales", kind: "sales", href: "/sales/outreach", division: divName.sales ?? "Sales",
    brand: brandName[d.brand_id] ?? d.brand_id, agent: "AG-14 Outreach Writer", what: `email · step ${d.step} of 3`,
    preview: `${(Array.isArray(d.sales_accounts) ? d.sales_accounts[0] : d.sales_accounts)?.company ?? "Lead"}: ${d.subject}`,
    channel: "email", type: "sales_outreach", requested_at: d.created_at, error: null,
  }));
  // Items of a week that is itself still waiting are decided on the week page, so they are not listed one by one.
  const pendingWeeks = new Set((weeks ?? []).map((w) => w.id));
  const itemRows: PendingRow[] = (items ?? []).filter((i) => !(i.week_plan_id && i.status === "needs_approval" && pendingWeeks.has(i.week_plan_id)))
    .filter((i) => canSeeBrand(user, i.brand_id) && canSeeDivision(user, agentDiv[i.agent_id ?? ""] ?? "marketing")).map((i) => ({
    id: i.id, division_id: agentDiv[i.agent_id ?? ""] ?? "marketing",
    kind: i.status === "failed" ? "failed" : "approval",
    // Newsletters are reviewed as a full email before approval (CEO, 20 Dec), never approved in one click here.
    ...(i.type === "newsletter" && i.status === "needs_approval" ? { review: true, href: `/content/${i.id}/preview` } : {}),
    division: divName[agentDiv[i.agent_id ?? ""] ?? "marketing"] ?? "Marketing",   // manual posts belong to Marketing
    brand: brandName[i.brand_id] ?? i.brand_id,
    agent: i.agent_id ? `${i.agent_id} ${agentName[i.agent_id] ?? ""}`.trim() : "You",
    what: `${i.channel} · ${i.type.replace(/_/g, " ")}${i.week_plan_id && i.plan_day ? ` · week plan, day ${i.plan_day}` : ""}`,
    preview: i.title || firstLine(i.body) || "(untitled)",
    channel: i.channel, type: i.type,
    requested_at: i.status === "failed" ? i.updated_at : i.created_at,
    error: i.last_error,
  }));
  return [...itemRows, ...weekRows, ...salesRows].sort((a, b) => a.requested_at.localeCompare(b.requested_at));
}

// The number shown in the sidebar and in the banner on every page: everything waiting for the CEO, in every unit.
export async function pendingCount(): Promise<{ approvals: number; failed: number }> {
  const rows = await loadPending(500);
  const failed = rows.filter((r) => r.kind === "failed").length;
  return { approvals: rows.length - failed, failed };
}

// Internal reports (weekly report, competitor brief): read, not decided (UX review M2). Unread = still "needs approval".
export type ReportRow = { id: string; brand: string; agent: string; title: string; type: string; created_at: string; unread: boolean };

export async function loadReports(limit = 50): Promise<ReportRow[]> {
  const [{ data: items }, { data: brands }, { data: agents }] = await Promise.all([
    db().from("content_items").select("id,brand_id,agent_id,type,title,body,status,created_at")
      .eq("channel", "internal").neq("status", "rejected").order("created_at", { ascending: false }).limit(limit),
    db().from("brands").select("id,name"),
    db().from("agents").select("id,name"),
  ]);
  const user = await currentUser();
  const brandName = Object.fromEntries((brands ?? []).map((b) => [b.id, b.name]));
  const agentName = Object.fromEntries((agents ?? []).map((a) => [a.id, a.name]));
  return (items ?? []).filter((i) => canSeeBrand(user, i.brand_id)).map((i) => ({
    id: i.id, brand: brandName[i.brand_id] ?? i.brand_id,
    agent: i.agent_id ? `${agentName[i.agent_id] ?? i.agent_id}` : "You",
    title: i.title || (i.body || "").split("\n").find((l: string) => l.trim()) || "(untitled)",
    type: i.type, created_at: i.created_at, unread: i.status === "needs_approval",
  }));
}
