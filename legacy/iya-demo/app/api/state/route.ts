import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { db } from "@/lib/db";
import { sweepTimeouts } from "@/lib/orchestrator";
import { cfg } from "@/lib/config";

export const dynamic = "force-dynamic";

// Everything the screen needs, polled every 2 seconds.
export async function GET(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const url = new URL(req.url);
  const wanted = url.searchParams.get("mission");
  await sweepTimeouts().catch((e) => console.error("sweep", e));

  const missionsQ = await db().from("missions").select("id, instruction, status, created_at, finished_at").order("created_at", { ascending: false }).limit(10);
  const missions = missionsQ.data || [];
  const missionId = wanted || missions[0]?.id;
  let mission = null, messages: unknown[] = [], orders: unknown[] = [];
  if (missionId) {
    mission = (await db().from("missions").select("*").eq("id", missionId).single()).data;
    messages = (await db().from("agent_messages").select("*").eq("mission_id", missionId).order("id")).data || [];
    orders = (await db().from("work_orders").select("*").eq("mission_id", missionId).order("created_at")).data || [];
  }
  const leads = (await db().from("leads").select("*").order("created_at", { ascending: false }).limit(20)).data || [];
  return NextResponse.json({
    mission, messages, orders, leads, missions,
    links: { sheet: cfg.sheetUrl, youtube: cfg.youtubeStudioUrl },
    config: { n8n: Boolean(cfg.n8nBaseUrl), claude: Boolean(cfg.anthropicKey || cfg.openaiKey), brain: cfg.anthropicKey ? "Claude" : cfg.openaiKey ? "OpenAI" : "rules", secret: Boolean(cfg.sharedSecret) },
  });
}
