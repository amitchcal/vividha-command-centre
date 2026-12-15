// Newsletter · Preflight — check the item and the brand's Brevo settings, then build the draft campaign.
// Settings: brand_profiles.extras.brevo = { "sender_name": "", "sender_email": "", "list_ids": [2], "reply_to": "" }.
// sender_email must be a verified sender in Brevo. auto_send: true sends the campaign to the list right after
// the CEO's approval (CEO decision 15 Dec 2026); otherwise it stays a Brevo draft. Stories: US-20, US-28.
const item = $('Check claim').first().json.item;
const res = $input.first().json;
const row = res.statusCode === 200 && Array.isArray(res.body) ? res.body[0] : null;
const bv = (row && row.extras && row.extras.brevo) || {};
const meta = item.meta || {};
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const lists = (Array.isArray(bv.list_ids) ? bv.list_ids : [bv.list_ids]).map(Number).filter((n) => Number.isInteger(n) && n > 0);

const errors = [];
if (item.channel !== 'email' || item.type !== 'newsletter') errors.push(`item is ${item.channel} · ${item.type}, not email · newsletter`);
if (!row) errors.push(`could not read the brand profile (HTTP ${res.statusCode})`);
if (!EMAIL.test(String(bv.sender_email || ''))) errors.push('extras.brevo.sender_email is not set in the brand profile');
if (!lists.length) errors.push('extras.brevo.list_ids is not set in the brand profile');
if (!item.title) errors.push('the newsletter has no subject line (title)');
if (errors.length) return [{ json: { ok: false, error: errors.join('; '), brand_id: item.brand_id } }];

// Minimal, safe markdown → HTML (headings, bold, italic, links, lists, paragraphs).
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
const blocks = String(item.body).replace(/\r/g, '').split(/\n\s*\n/);
const html = blocks.map((b) => {
  const lines = b.split('\n');
  if (/^#{1,3}\s/.test(b)) { const n = b.match(/^#+/)[0].length; return `<h${n + 1}>${inline(b.replace(/^#+\s*/, ''))}</h${n + 1}>`; }
  if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
  if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`;
  return `<p>${lines.map(inline).join('<br>')}</p>`;
}).join('\n');
const cta = meta.cta_url && /^https?:\/\//.test(meta.cta_url)
  ? `<p style="margin:24px 0"><a href="${esc(meta.cta_url)}" style="background:#111;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">${esc(meta.cta_label || 'Learn more')}</a></p>` : '';
const built = `<!DOCTYPE html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;color:#222;max-width:600px;margin:0 auto;padding:16px">
${html}
${cta}
<p style="font-size:12px;color:#777;margin-top:32px">You are receiving this because you subscribed. <a href="{{ unsubscribe }}">Unsubscribe</a></p>
</body></html>`;
// A designed issue from the newsletter generator (meta.html) is used as it is; otherwise the body is converted.
const designed = typeof meta.html === 'string' && /^\s*<!DOCTYPE html>/i.test(meta.html) && meta.html.length < 900000
  && meta.html.includes('{{ unsubscribe }}') && !/<script/i.test(meta.html);
const htmlContent = designed ? meta.html : built;

const stamp = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ');
return [{ json: { ok: true, brand_id: item.brand_id, send: bv.auto_send === true, campaign: {
  name: `${item.title} · ${stamp} IST · cc-${String(item.id).slice(0, 8)}`.slice(0, 250),
  subject: item.title,
  previewText: meta.preheader || undefined,
  sender: { name: bv.sender_name || undefined, email: bv.sender_email },
  replyTo: EMAIL.test(String(bv.reply_to || '')) ? bv.reply_to : undefined,
  htmlContent,
  recipients: { listIds: lists },
  // No "tag": Brevo's free plan refuses campaign tags (HTTP 405, 14 Dec 2026). The item id is in the campaign name instead.
} } }];
