// Competitors · Config — weekly competitor pages → AG-13 (Competitive Intelligence) brief. Story: US-19.
// Competitors live in brand_profiles.competitors: ["https://…"] or [{ "name", "url", "tier", "note", "active" }], edited at /competitors.
const BRANDS = ['vividha', 'accelpro'];   // core first, then live child units
const MAX_SOURCES = 8;          // pages fetched per brand per run (keep in step with MAX_TRACKED in the web app)
const MAX_CHARS = 3500;         // text kept per page (keeps the Claude request small)
const SUPABASE_URL = 'https://crxhjbilasvmemawgcsb.supabase.co';
const RUNNER_URL = 'https://radiant-snapdragon-793869.hostingersite.com/webhook/ag-run';

const only = String(($input.first() && $input.first().json.brand_id) || '').trim();
return (only ? [only] : BRANDS).map((brand_id) => ({
  json: { brand_id, agent_id: 'AG-13', max_sources: MAX_SOURCES, max_chars: MAX_CHARS,
    supabase_url: SUPABASE_URL, runner_url: RUNNER_URL, started_at: new Date().toISOString() },
}));
