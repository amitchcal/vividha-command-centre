import { NextResponse, after } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { createMission, planMission } from "@/lib/orchestrator";

export const maxDuration = 120; // planning makes two Claude calls

// Amit's instruction to the Chief of Staff. Returns at once; planning continues in the background.
export async function POST(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { instruction } = await req.json().catch(() => ({}));
  const text = String(instruction || "").trim().slice(0, 1000);
  if (!text) return NextResponse.json({ error: "Type an instruction first." }, { status: 400 });
  const id = await createMission(text);
  after(() => planMission(id).catch((e) => console.error("planMission", e)));
  return NextResponse.json({ mission_id: id });
}
