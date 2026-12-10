// Runner · Saved — check the insert and build one Telegram approval card per item. Stories: US-03.
const cfg = $('Config').first().json;
const br = $('Build request').first().json;
const res = $input.first().json;
const short = (b) => (typeof b === 'string' ? b : JSON.stringify(b || '')).slice(0, 300);

if (res.statusCode < 200 || res.statusCode >= 300) {
  return [{ json: { ok: false, error: `Saving items failed: HTTP ${res.statusCode} ${short(res.body)}` } }];
}
const items = Array.isArray(res.body) ? res.body : [];
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

const cards = items.map((it) => {
  const warn = (it.meta && it.meta.warnings || []).map((w) => `⚠️ ${esc(w)}`).join('\n');
  const text = [
    `<b>${esc(br.brand_name)} · ${esc(br.agent_name)}</b>`,
    `${esc(it.channel)} · ${esc(it.type)}${it.scheduled_at ? ` · ${esc(new Date(it.scheduled_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }))}` : ''}`,
    it.title ? `\n<b>${esc(it.title)}</b>` : '',
    esc(cut(it.body, 2800)),
    warn ? `\n${warn}` : '',
    `\n<a href="${cfg.cc_url}/content/${it.id}">Open in Command Centre</a>`,
  ].filter(Boolean).join('\n');
  // The Approve button says what will happen next.
  const approve_label = it.channel === 'email' && ['outreach_email', 'reply'].includes(it.type) ? '✅ Approve & send'
    : it.channel === 'email' && it.type === 'newsletter' ? '✅ Approve → Brevo draft' : '✅ Approve';
  return { json: { ok: true, id: it.id, chat_id: cfg.ceo_chat_id, text: cut(text, 4000), approve_label } };
});
return cards.length ? cards : [{ json: { ok: false, error: 'Insert returned no rows' } }];
