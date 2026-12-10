// Runner · Parse output — turn Claude's reply into content_items rows, or a clear error. Stories: US-03, US-05.
const cfg = $('Config').first().json;
const br = $('Build request').first().json;
const res = $input.first().json;
const short = (b) => (typeof b === 'string' ? b : JSON.stringify(b || '')).slice(0, 500);

if (res.statusCode !== 200) {
  const msg = res.body && res.body.error ? `${res.body.error.type}: ${res.body.error.message}` : short(res.body);
  return [{ json: { ok: false, error: `Claude API error (HTTP ${res.statusCode}): ${msg}` } }];
}
const text = (res.body.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim();
if (res.body.stop_reason === 'max_tokens') {
  return [{ json: { ok: false, error: `The reply was cut off at max_tokens (${br.request.max_tokens}). Raise max_tokens for ${cfg.agent_id} or ask for fewer items.` } }];
}

// Accept a bare object, or one wrapped in a code fence or stray prose.
let out = null;
const cand = [text, (text.match(/```(?:json)?\s*([\s\S]*?)```/) || [])[1], text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)];
for (const c of cand) { if (!c) continue; try { out = JSON.parse(c); break; } catch (e) { /* try next */ } }
if (!out || !Array.isArray(out.items)) return [{ json: { ok: false, error: `Reply was not the agreed JSON: ${short(text)}` } }];
if (!out.items.length) return [{ json: { ok: false, error: `The agent returned no items. Its note: ${out.summary || '(none)'}` } }];

const CHANNELS = ['youtube', 'instagram', 'facebook', 'linkedin', 'linkedin_personal', 'email', 'web', 'internal'];
const TYPES = ['post', 'carousel', 'reel', 'short', 'video', 'story', 'article', 'newsletter', 'reply', 'landing_page',
  'outreach_email', 'video_plan', 'design_brief', 'calendar', 'report', 'brief', 'ad_plan'];
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const suffix = Date.now().toString(36).slice(-4);

const rows = [];
const problems = [];
out.items.slice(0, 20).forEach((it, i) => {
  const n = i + 1;
  if (!CHANNELS.includes(it.channel)) { problems.push(`item ${n}: unknown channel "${it.channel}"`); return; }
  if (!TYPES.includes(it.type)) { problems.push(`item ${n}: unknown type "${it.type}"`); return; }
  const body = String(it.body || '').trim();
  if (!body) { problems.push(`item ${n}: empty body`); return; }
  // Feeders may pin facts the model must not change (recipient, thread) via payload.force_meta.
  const forced = cfg.payload && typeof cfg.payload.force_meta === 'object' && cfg.payload.force_meta ? cfg.payload.force_meta : {};
  const meta = { ...(it.meta && typeof it.meta === 'object' ? it.meta : {}), ...forced };
  const all = `${it.title || ''} ${body} ${JSON.stringify(meta)}`.toLowerCase();
  const hits = br.banned.filter((w) => w && all.includes(w));
  if (hits.length) meta.warnings = [...(meta.warnings || []), `Uses banned words: ${hits.join(', ')}`];
  const at = it.scheduled_at && !isNaN(Date.parse(it.scheduled_at)) ? new Date(it.scheduled_at).toISOString() : null;
  rows.push({
    brand_id: cfg.brand_id,
    work_order_id: cfg.work_order_id,
    agent_id: cfg.agent_id,
    channel: it.channel,
    type: it.type,
    pillar: it.pillar ? String(it.pillar).slice(0, 120) : null,
    title: it.title ? String(it.title).slice(0, 300) : null,
    body: body.slice(0, 20000),
    hashtags: (Array.isArray(it.hashtags) ? it.hashtags : []).map((h) => String(h).replace(/^#/, '').trim()).filter(Boolean).slice(0, 15),
    meta: { ...meta, prompt_version: br.prompt_version },
    slug: it.type === 'landing_page' ? `${slugify(it.slug || it.title) || 'page'}-${suffix}` : null,
    scheduled_at: at,
    status: 'needs_approval',
    ai_label: true,
  });
});

if (!rows.length) return [{ json: { ok: false, error: `No usable items: ${problems.join('; ')}` } }];
return [{
  json: {
    ok: true,
    rows,
    summary: String(out.summary || '').slice(0, 500),
    problems,
    usage: res.body.usage || null,
    model: res.body.model || br.request.model,
  },
}];
