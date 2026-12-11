// Weekly report · Config — which brands get a Monday report from AG-11 (Marketing Analyst). Story: US-18.
// Add a brand id to BRANDS to include it; nothing else changes.
const BRANDS = ['vividha', 'accelpro'];   // core first, then live child units
const DAYS = 7;
const SUPABASE_URL = 'https://crxhjbilasvmemawgcsb.supabase.co';
const RUNNER_URL = 'https://radiant-snapdragon-793869.hostingersite.com/webhook/ag-run';

// "Run test" may pass { brand_id } to report on one brand only.
const only = String(($input.first() && $input.first().json.brand_id) || '').trim();
const list = only ? [only] : BRANDS;
return list.map((brand_id) => ({
  json: { brand_id, days: DAYS, agent_id: 'AG-11', supabase_url: SUPABASE_URL, runner_url: RUNNER_URL, started_at: new Date().toISOString() },
}));
