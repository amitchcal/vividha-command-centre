import { NextResponse, after } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { db, addMessage } from "@/lib/db";
import { AGENTS, AgentId } from "@/lib/config";
import { dispatchReady } from "@/lib/orchestrator";

export const maxDuration = 120;

// Hub page: run ONE agent workflow directly (no Chief of Staff / CMO planning).
export async function POST(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const agent = String(body.agent || "") as AgentId;
  if (!(agent in AGENTS)) return NextResponse.json({ error: "Unknown agent" }, { status: 400 });

  // One run per agent at a time, so a double click cannot fire a workflow twice.
  const { data: busy } = await db().from("work_orders").select("id").eq("agent", agent).in("status", ["waiting", "working"]).limit(1);
  if (busy?.length) return NextResponse.json({ error: `${AGENTS[agent].name} is already working. Wait for it to finish.` }, { status: 409 });

  let command = "";
  if (agent === "DM-04") command = String(body.topic || "").replace(/^\/+/, "").trim().slice(0, 120) || "AI for project managers: save 5 hours a week";
  if (agent === "DM-05") command = `video flow ${Math.min(60, Math.max(8, parseInt(String(body.seconds || "30"), 10) || 30))}`;
  if (agent === "DM-06") command = "/post";

  const { data: m, error } = await db().from("missions")
    .insert({ instruction: `Direct run from the hub: ${AGENTS[agent].name} (${command})`, status: "running" }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db().from("work_orders").insert({ mission_id: m.id, agent, workflow: AGENTS[agent].workflow, command, status: "waiting" });
  await addMessage(m.id, "Amit", agent, { kind: "order", command, reason: "Direct run from the hub page" });
  after(() => dispatchReady(m.id).catch((e) => console.error("hub dispatch", e)));
  return NextResponse.json({ mission_id: m.id, command });
}
