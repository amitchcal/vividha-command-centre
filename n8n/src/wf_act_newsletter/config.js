// Newsletter · Config — an approved AG-08 newsletter becomes a Brevo DRAFT campaign. Nothing is ever sent from here:
// the CEO reviews and sends (or schedules) it in Brevo. Request: { brand_id, content_item_id }. Story: US-20.
const SUPABASE_URL = 'https://crxhjbilasvmemawgcsb.supabase.co';
const BREVO_URL = 'https://api.brevo.com/v3';
const raw = $input.first().json;
const req = raw && typeof raw.body === 'object' && raw.body !== null ? raw.body : raw;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const brand = String(req.brand_id || '').trim();
const item = String(req.content_item_id || '').trim();
const errors = [];
if (!/^[a-z0-9_]+$/.test(brand)) errors.push('brand_id is missing or invalid');
if (!UUID.test(item)) errors.push('content_item_id is missing or not a UUID');
return [{ json: {
  agent_id: 'AG-08', ok: errors.length === 0, error: errors.length ? errors.join('; ') : null,
  brand_id: brand, content_item_id: item, work_order_id: null,
  supabase_url: SUPABASE_URL, brevo_url: BREVO_URL, started_at: new Date().toISOString(),
} }];
