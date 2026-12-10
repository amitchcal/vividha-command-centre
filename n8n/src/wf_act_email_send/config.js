// Email send · Config — an approved outreach email or support reply is sent from the brand's mailbox.
// The CEO's approval is the human check: nothing reaches this workflow without it.
// Request: { brand_id, content_item_id, agent_id? }. Stories: US-03, US-06, US-14, US-15.
const SUPABASE_URL = 'https://crxhjbilasvmemawgcsb.supabase.co';
const raw = $input.first().json;
const req = raw && typeof raw.body === 'object' && raw.body !== null ? raw.body : raw;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const brand = String(req.brand_id || '').trim();
const item = String(req.content_item_id || '').trim();
const errors = [];
if (!/^[a-z0-9_]+$/.test(brand)) errors.push('brand_id is missing or invalid');
if (!UUID.test(item)) errors.push('content_item_id is missing or not a UUID');
return [{ json: {
  agent_id: /^AG-\d{2}$/.test(String(req.agent_id || '')) ? req.agent_id : 'AG-14',
  ok: errors.length === 0, error: errors.length ? errors.join('; ') : null,
  brand_id: brand, content_item_id: item, work_order_id: null,
  supabase_url: SUPABASE_URL, started_at: new Date().toISOString(),
} }];
