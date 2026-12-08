import { NextResponse, after } from "next/server";
import { secretOk } from "@/lib/auth";
import { db } from "@/lib/db";
import { handleResult } from "@/lib/orchestrator";

export const maxDuration = 120; // the last result triggers the final report (two Claude calls)

// Callbacks from n8n (lead workflow and the three agent workflows). Header x-demo-secret is required.
export async function POST(req: Request) {
  if (!secretOk(req.headers.get("x-demo-secret"))) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Bad JSON" }, { status: 400 });

  const source = String(body.source || "unknown").slice(0, 10);
  const orderId = typeof body.order_id === "string" && /^[0-9a-f-]{36}$/i.test(body.order_id) ? body.order_id : null;
  await db().from("events").insert({ source, order_id: orderId, type: String(body.type || "result"), status: body.status ?? null, payload: body });

  if (body.type === "lead" && body.lead) {
    const l = body.lead;
    await db().from("leads").insert({
      name: String(l.name || "").slice(0, 100), email_masked: String(l.email || "").slice(0, 120),
      mail_status: String(l.mail_status || "").slice(0, 60), consent: String(l.consent || ""), source: String(l.source || source),
    });
  }
  if (orderId) {
    const links = Array.isArray(body.links) ? body.links.filter((x: unknown) => typeof x === "string").slice(0, 5) : [];
    after(() => handleResult(orderId, String(body.status || "done"), String(body.summary || "").slice(0, 2000), links)
      .catch((e) => console.error("handleResult", e)));
  }
  return NextResponse.json({ ok: true });
}
