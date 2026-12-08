import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { db } from "@/lib/db";
import { sweepTimeouts } from "@/lib/orchestrator";
import { cfg } from "@/lib/config";

export const dynamic = "force-dynamic";

// Latest order of each agent + latest leads, for the hub page.
export async function GET() {
  if (!(await isSignedIn())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  await sweepTimeouts().catch((e) => console.error("sweep", e));
  const latest: Record<string, unknown> = {};
  for (const agent of ["DM-04", "DM-05", "DM-06"]) {
    const { data } = await db().from("work_orders").select("*").eq("agent", agent).order("created_at", { ascending: false }).limit(1);
    latest[agent] = data?.[0] || null;
  }
  const leads = (await db().from("leads").select("*").order("created_at", { ascending: false }).limit(5)).data || [];
  return NextResponse.json({ latest, leads, links: { sheet: cfg.sheetUrl, youtube: cfg.youtubeStudioUrl } });
}
