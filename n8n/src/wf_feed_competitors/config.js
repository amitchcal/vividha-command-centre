// Competitors · Config — monthly competitor pages → AG-13 (Competitive Intelligence) brief. Story: US-19.
// The schedule fires every Wednesday; only the first Wednesday of the month runs (CEO, 13 Dec 2026). Manual runs always go.
// Competitors live in brand_profiles.competitors: ["https://…"] or [{ "name", "url", "tier", "note", "active" }], edited at /competitors.
const BRANDS = ['vividha', 'accelpro'];   // core first, then live child units
const MAX_SOURCES = 8;          // pages fetched per brand per run (keep in step with MAX_TRACKED in the web app)
const MAX_CHARS = 3500;         // text kept per page (keeps the Claude request small)
const SUPABASE_URL = 'https://crxhjbilasvmemawgcsb.supabase.co';
const RUNNER_URL = 'https://radiant-snapdragon-793869.hostingersite.com/webhook/ag-run';

const j = ($input.first() && $input.first().json) || {};
const scheduled = 'Day of month' in j || 'timestamp' in j;
const dayIST = Number(new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(8, 10));
if (scheduled && dayIST > 7) return [];   // not the first Wednesday: skip quietly
const only = String(j.brand_id || '').trim();
return (only ? [only] : BRANDS).map((brand_id) => ({
  json: { brand_id, agent_id: 'AG-13', max_sources: MAX_SOURCES, max_chars: MAX_CHARS,
    supabase_url: SUPABASE_URL, runner_url: RUNNER_URL, started_at: new Date().toISOString() },
}));
