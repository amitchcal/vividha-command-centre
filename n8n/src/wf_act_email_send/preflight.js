// Email send · Preflight — check the approved item and build the message for the brand's mailbox. Stories: US-03, US-14, US-15.
// Each brand sends from its own Hostinger mailbox; a BCC copy goes to that mailbox, because SMTP does not file a "Sent" copy.
// "mailbox" picks the n8n SMTP login (Send · AccelPro / AccelSmith / Vividha); several units may share one.
const MAILBOXES = {
  vividha:    { mailbox: 'vividha',    name: 'Vividha Enterprise', email: 'info@vividhaenterprise.com' },  // core unit
  accelpro:   { mailbox: 'accelpro',   name: 'AccelPro Academy',   email: 'info@accelpro.academy' },
  consulting: { mailbox: 'accelsmith', name: 'AccelSmith',         email: 'info@accelsmith.com' },
  affiqube:   { mailbox: 'vividha',    name: 'Vividha Enterprise', email: 'info@vividhaenterprise.com' },  // umbrella until Affiqube has its own mailbox
};
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const item = $('Check claim').first().json.item;
const meta = item.meta || {};
const to = String(meta.to_email || '').trim();
const box = MAILBOXES[item.brand_id];

const errors = [];
if (item.channel !== 'email') errors.push(`channel is "${item.channel}", not email`);
if (!['outreach_email', 'reply'].includes(item.type)) errors.push(`type "${item.type}" is not a one-to-one email`);
if (!EMAIL.test(to)) errors.push('meta.to_email is missing or not an email address');
if (!box) errors.push(`no mailbox is set up for brand "${item.brand_id}"`);
if (errors.length) return [{ json: { ok: false, error: errors.join('; '), brand_id: item.brand_id } }];

// Subject: replies keep the customer's subject with "Re:".
let subject = String(item.title || meta.subject || '(no subject)').trim();
if (item.type === 'reply' && meta.original_subject && !/^re:/i.test(subject)) subject = `Re: ${meta.original_subject}`;

// Plain text = the body as written; HTML = the same with light markdown (bold, italic, links, lists, paragraphs).
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
const text = String(item.body || '').replace(/\r/g, '');
const html = text.split(/\n\s*\n/).map((b) => {
  const lines = b.split('\n');
  if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
  if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`;
  return `<p>${lines.map(inline).join('<br>')}</p>`;
}).join('\n');
const plain = text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)');

return [{ json: { ok: true, brand_id: item.brand_id, mailbox: box.mailbox,
  from: `"${box.name}" <${box.email}>`, to, bcc: box.email, reply_to: box.email, subject,
  text: plain,
  html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#222">${html}</div>` } }];
