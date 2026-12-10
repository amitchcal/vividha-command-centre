// Runner · Config — one entry point for every writing agent. Validates the request and sets run constants.
// Request: { brand_id, agent_id, work_order_id?, command|task, payload? }. Stories: US-01, US-02, US-06.
const SUPABASE_URL = 'https://crxhjbilasvmemawgcsb.supabase.co';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const COMMAND_CENTRE_URL = 'https://vividha-command-centre.vercel.app';   // used for "open in Command Centre" links
const CEO_CHAT_ID = '8697543681';                                    // Telegram chat that approves items
const FALLBACK_MODEL = 'claude-sonnet-5-5';

const raw = $input.first().json;
const req = raw && typeof raw.body === 'object' && raw.body !== null ? raw.body : raw;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const brand = String(req.brand_id || '').trim();
const agent = String(req.agent_id || '').trim().toUpperCase();
const task = String(req.task || req.command || '').trim();
const payload = req.payload && typeof req.payload === 'object' ? req.payload : (req.payload ? { note: String(req.payload) } : {});

const errors = [];
if (!/^[a-z0-9_]+$/.test(brand)) errors.push('brand_id is missing or invalid');
if (!/^AG-\d{2}$/.test(agent)) errors.push('agent_id is missing or invalid (expected AG-01 … AG-99)');
if (task.length < 3) errors.push('task is missing: say what the agent should do');
if (task.length > 4000) errors.push('task is too long (max 4,000 characters)');

return [{
  json: {
    ok: errors.length === 0,
    error: errors.length ? errors.join('; ') : null,
    brand_id: brand,
    agent_id: agent,
    task,
    payload,
    work_order_id: UUID.test(String(req.work_order_id || '')) ? req.work_order_id : null,
    notify: req.notify !== false,          // send approval cards to Telegram unless the caller says no
    supabase_url: SUPABASE_URL,
    anthropic_url: ANTHROPIC_URL,
    cc_url: COMMAND_CENTRE_URL,
    ceo_chat_id: CEO_CHAT_ID,
    fallback_model: FALLBACK_MODEL,
    started_at: new Date().toISOString(),
  },
}];
