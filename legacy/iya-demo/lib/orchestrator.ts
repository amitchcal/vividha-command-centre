// Runs a mission: Amit -> Chief of Staff -> CMO -> agents (n8n) -> CMO -> Chief of Staff -> Amit.
// Plain code, no AI: the AI only plans and summarises (see agents.ts).
import { db, addMessage } from "./db";
import { AGENTS, AgentId, cfg } from "./config";
import { chiefOfStaffPlan, cmoPlan, cmoSummary, cosFinalReport, Brief } from "./agents";

type OrderRow = {
  id: string; mission_id: string; agent: AgentId; workflow: string; command: string;
  depends_on: string | null; status: string; result: Record<string, unknown> | null;
  started_at: string | null; finished_at: string | null;
};

export async function createMission(instruction: string) {
  const { data, error } = await db().from("missions").insert({ instruction, status: "planning" }).select().single();
  if (error) throw error;
  await addMessage(data.id, "Amit", "O-01", { text: instruction });
  return data.id as string;
}

export async function planMission(missionId: string) {
  const { data: m } = await db().from("missions").select("*").eq("id", missionId).single();
  if (!m) return;

  // 1. Chief of Staff writes the brief (or asks a question).
  const cos = await chiefOfStaffPlan(m.instruction);
  if (cos.needs_input || !cos.brief) {
    await addMessage(missionId, "O-01", "Amit", { text: cos.question || "Could you give me a topic?", kind: "question" });
    await db().from("missions").update({ status: "needs_input" }).eq("id", missionId);
    return;
  }
  await db().from("missions").update({ brief: cos.brief, status: "running" }).eq("id", missionId);
  await addMessage(missionId, "O-01", "Amit", { text: cos.note_to_amit, fallback: cos.fallback || false });
  await addMessage(missionId, "O-01", "O-03", { kind: "brief", brief: cos.brief });

  // 2. CMO turns the brief into work orders.
  const cmo = await cmoPlan(cos.brief, m.instruction);
  if (!cmo.orders.length) {
    await addMessage(missionId, "O-03", "O-01", { text: "None of my agents can do this request.", kind: "note" });
    await finishMission(missionId);
    return;
  }
  const hasContent = cmo.orders.some((o) => o.agent === "DM-04");
  const rows = cmo.orders.map((o) => ({
    mission_id: missionId, agent: o.agent, workflow: AGENTS[o.agent].workflow, command: o.command,
    depends_on: o.agent === "DM-05" && hasContent ? "DM-04" : null, status: "waiting",
  }));
  await db().from("work_orders").insert(rows);
  await addMessage(missionId, "O-03", "O-01", { text: cmo.note_to_cos, fallback: cmo.fallback || false });
  for (const o of cmo.orders) {
    await addMessage(missionId, "O-03", o.agent, { kind: "order", command: o.command, reason: o.reason });
  }

  // 3. Start every order that is not waiting for another.
  await dispatchReady(missionId);
}

export async function dispatchReady(missionId: string) {
  const { data: orders } = await db().from("work_orders").select("*").eq("mission_id", missionId);
  if (!orders) return;
  for (const o of orders as OrderRow[]) {
    if (o.status !== "waiting") continue;
    const dep = o.depends_on ? (orders as OrderRow[]).find((x) => x.agent === o.depends_on) : null;
    if (dep && dep.status === "failed") {
      await completeOrder(o, "failed", { summary: `Skipped because ${dep.agent} failed.` });
      continue;
    }
    if (dep && dep.status !== "done") continue;
    await startOrder(o);
  }
  await maybeFinish(missionId);
}

async function startOrder(o: OrderRow) {
  // Claim the order first so two callbacks cannot start it twice.
  const { data: claimed } = await db().from("work_orders")
    .update({ status: "working", started_at: new Date().toISOString() })
    .eq("id", o.id).eq("status", "waiting").select();
  if (!claimed?.length) return;
  const agent = AGENTS[o.agent];
  try {
    if (!cfg.n8nBaseUrl) throw new Error("N8N_BASE_URL is not set.");
    const res = await fetch(`${cfg.n8nBaseUrl}/webhook/${agent.path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo-secret": cfg.sharedSecret },
      body: JSON.stringify({ order_id: o.id, command: o.command, chatId: cfg.telegramChatId }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`n8n answered ${res.status}. Is the workflow ${agent.workflow} active?`);
    await db().from("events").insert({ source: "app", order_id: o.id, type: "dispatched", status: "working", payload: { path: agent.path } });
  } catch (e) {
    await completeOrder({ ...o, status: "working" }, "failed", { summary: e instanceof Error ? e.message : String(e) });
  }
}

export async function completeOrder(o: OrderRow, status: "done" | "failed", result: Record<string, unknown>) {
  const { data } = await db().from("work_orders")
    .update({ status, result, finished_at: new Date().toISOString() })
    .eq("id", o.id).in("status", ["waiting", "working"]).select();
  if (!data?.length) return false; // already finished
  await addMessage(o.mission_id, o.agent, "O-03", { kind: "result", status, ...result });
  return true;
}

// Called from /api/events when n8n reports back.
export async function handleResult(orderId: string, status: string, summary: string, links: string[]) {
  const { data: o } = await db().from("work_orders").select("*").eq("id", orderId).single();
  if (!o) return;
  const ok = await completeOrder(o as OrderRow, status === "done" ? "done" : "failed", { summary, links });
  if (ok) await dispatchReady(o.mission_id);
}

// Orders that never report back are failed after the timeout (checked on every poll).
export async function sweepTimeouts() {
  const cutoff = new Date(Date.now() - cfg.orderTimeoutMinutes * 60000).toISOString();
  const { data } = await db().from("work_orders").select("*").eq("status", "working").lt("started_at", cutoff);
  for (const o of (data || []) as OrderRow[]) {
    const ok = await completeOrder(o, "failed", { summary: `No report from n8n within ${cfg.orderTimeoutMinutes} minutes. Check the ${o.workflow} execution in n8n.` });
    if (ok) await dispatchReady(o.mission_id);
  }
}

async function maybeFinish(missionId: string) {
  const { data: orders } = await db().from("work_orders").select("*").eq("mission_id", missionId);
  if (!orders?.length || orders.some((o) => o.status === "waiting" || o.status === "working")) return;
  // Only one caller may write the final report.
  const { data: claimed } = await db().from("missions").update({ status: "reporting" }).eq("id", missionId).eq("status", "running").select();
  if (!claimed?.length) return;
  await finishMission(missionId);
}

async function finishMission(missionId: string) {
  const { data: m } = await db().from("missions").select("*").eq("id", missionId).single();
  const { data: orders } = await db().from("work_orders").select("*").eq("mission_id", missionId);
  const results = ((orders || []) as OrderRow[]).map((o) => ({
    agent: `${o.agent} ${AGENTS[o.agent].name}`, status: o.status,
    summary: String(o.result?.summary || ""), links: (o.result?.links as string[]) || [],
  }));
  const cmo = await cmoSummary((m?.brief || {}) as Brief, results);
  await addMessage(missionId, "O-03", "O-01", { kind: "summary", text: cmo.summary });
  const cos = await cosFinalReport(m?.instruction || "", cmo.summary, results);
  await addMessage(missionId, "O-01", "Amit", { kind: "report", text: cos.report, follow_up: cos.follow_up });
  const failed = results.some((r) => r.status !== "done");
  await db().from("missions").update({
    status: failed ? "failed" : "done", final_report: cos.report, finished_at: new Date().toISOString(),
  }).eq("id", missionId);
}
