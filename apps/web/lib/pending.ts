// Pending actions across every brand and division (US-22): drafts waiting for approval, and failed publishes.
import { db } from "./db";
import { agentDivisions, listDivisions } from "./divisions";
import { canSeeBrand, canSeeDivision, currentUser } from "./session";

export type PendingRow = {
  id: string; division_id: string; kind: "approval" | "failed";
  division: string; brand: string; agent: string;
  what: string; preview: string; channel: string; type: string;
  requested_at: string; error: string | null;
};

export async function loadPending(limit = 50): Promise<PendingRow[]> {
  const [{ data: items }, { data: brands }, agentDiv, divisions, { data: agents }] = await Promise.all([
    db().from("content_items").select("id,brand_id,agent_id,channel,type,title,body,status,created_at,updated_at,last_error")
      .in("status", ["needs_approval", "failed"]).order("created_at", { ascending: true }).limit(limit),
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
  return (items ?? []).filter((i) => canSeeBrand(user, i.brand_id) && canSeeDivision(user, agentDiv[i.agent_id ?? ""] ?? "marketing")).map((i) => ({
    id: i.id, division_id: agentDiv[i.agent_id ?? ""] ?? "marketing",
    kind: i.status === "failed" ? "failed" : "approval",
    division: divName[agentDiv[i.agent_id ?? ""] ?? "marketing"] ?? "Marketing",   // manual posts belong to Marketing
    brand: brandName[i.brand_id] ?? i.brand_id,
    agent: i.agent_id ? `${i.agent_id} ${agentName[i.agent_id] ?? ""}`.trim() : "You",
    what: `${i.channel} · ${i.type.replace(/_/g, " ")}`,
    preview: i.title || firstLine(i.body) || "(untitled)",
    channel: i.channel, type: i.type,
    requested_at: i.status === "failed" ? i.updated_at : i.created_at,
    error: i.last_error,
  }));
}
