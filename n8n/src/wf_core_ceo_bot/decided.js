// CEO bot · Decided — read decide_item's result and prepare the button answer and the updated card text.
const p = $('Parse update').first().json;
const res = $input.first().json;
const ok = res.statusCode === 200 && res.body && res.body.id;
const item = ok ? res.body : null;
const why = !ok ? (res.body && (res.body.message || res.body.hint)) || `HTTP ${res.statusCode}` : null;

const stamp = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
let line;
if (!ok) line = `⚠️ Not changed: ${why}`;
else if (item.status === 'rejected') line = `❌ Rejected ${stamp}`;
else if (item.status === 'published') line = `✅ Approved and live ${stamp}`;
else line = `✅ Approved ${stamp}: ready to publish`;

return [{
  json: {
    ok: Boolean(ok),
    callback_id: p.callback_id,
    chat_id: p.chat_id,
    message_id: p.message_id,
    toast: ok ? (item.status === 'rejected' ? 'Rejected' : 'Approved') : 'Not changed',
    text: `${p.original_text}\n\n${line}`.slice(0, 4000),
    item,
    // Approved emails go to an action workflow: one-to-one mail is sent from the brand mailbox, newsletters become Brevo drafts.
    needs_draft: Boolean(ok && item.status === 'scheduled' && item.channel === 'email' && ['outreach_email', 'reply', 'newsletter'].includes(item.type)),
  },
}];
