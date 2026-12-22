import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { cfg } from "./config";

let client: SupabaseClient | null = null;

// Server-only client (service role, bypasses RLS). Always filter by brand_id in queries (US-06).
export function db(): SupabaseClient {
  if (!client) {
    if (!cfg.supabaseUrl || !cfg.supabaseServiceKey) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set.");
    client = createClient(cfg.supabaseUrl, cfg.supabaseServiceKey, { auth: { persistSession: false } });
  }
  return client;
}

// Tests only: swap in an in-memory client.
export function setDbForTests(c: unknown) { client = c as SupabaseClient; }
