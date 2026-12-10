// Divisions of the company (Sales, Marketing, Support, Operations, HR, Admin, Finance). Stories: US-21, US-22.
import { db } from "./db";

export type Division = { id: string; name: string; sort: number; status: "live" | "starting" | "planned"; summary: string; planned: string[] };

export const DIVISION_STATUS: Record<Division["status"], string> = { live: "Live", starting: "Starting", planned: "Planned" };

export async function listDivisions(): Promise<Division[]> {
  const { data, error } = await db().from("divisions").select("id,name,sort,status,summary,planned").order("sort");
  if (error) throw new Error(error.message);
  return (data ?? []).map((d) => ({ ...d, planned: Array.isArray(d.planned) ? d.planned.map(String) : [] })) as Division[];
}

// Agent id → division id, for labelling pending items.
export async function agentDivisions(): Promise<Record<string, string>> {
  const { data } = await db().from("agents").select("id,division_id");
  return Object.fromEntries((data ?? []).map((a) => [a.id, a.division_id]));
}
