// GET /api/health – status of every service the Command Centre depends on (US-05).
// Signed-in users get the full list; anyone else gets only the overall status (for uptime monitors).
import { NextResponse } from "next/server";
import { cfg } from "@/lib/config";
import { db } from "@/lib/db";
import { isSignedIn } from "@/lib/auth";
import { runHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await runHealth({
    fetch,
    env: cfg,
    countBrands: async () => {
      const { count, error } = await db().from("brands").select("id", { count: "exact", head: true });
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
  const body = (await isSignedIn()) ? result : { overall: result.overall, at: result.at };
  return NextResponse.json(body, { status: result.overall === "down" ? 503 : 200, headers: { "cache-control": "no-store" } });
}
