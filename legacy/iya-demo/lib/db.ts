import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { cfg } from "./config";

let client: SupabaseClient | null = null;

// Server-only client (service role). Never import this file into a client component.
export function db(): SupabaseClient {
  if (!client) {
    if (!cfg.supabaseUrl || !cfg.supabaseServiceKey) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set.");
    client = createClient(cfg.supabaseUrl, cfg.supabaseServiceKey, { auth: { persistSession: false } });
  }
  return client;
}

export async function addMessage(missionId: string, from: string, to: string, content: Record<string, unknown>) {
  await db().from("agent_messages").insert({ mission_id: missionId, from_agent: from, to_agent: to, content });
}
