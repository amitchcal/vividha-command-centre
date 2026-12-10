// Support inbox · Build run — screen each new email; real enquiries → one AG-15 request each. Story: US-15.
// Skips: automated senders, mailing lists, our own address, and mail with no readable text.
// The reply comes back for approval and is sent from the brand mailbox; recipient and subject are pinned (force_meta).
const AUTO = /(no-?reply|do-?not-?reply|mailer-daemon|postmaster|notifications?@|bounce|newsletter@|news@|alerts?@)/i;
const pick = (v) => (v == null ? '' : typeof v === 'string' ? v : v.text || v.value || '');
const addr = (s) => ((String(s).match(/<([^>]+)>/) || [])[1] || String(s)).trim().toLowerCase();
const nameOf = (s) => String(s).replace(/<[^>]*>/, '').replace(/"/g, '').trim();

return $input.all().map((it) => {
  const m = it.json;
  const b = m._brand || {};
  const h = m.headers || {};
  const fromRaw = pick(m.from) || pick(h.from);
  const from_email = (m.from && m.from.value && m.from.value[0] && m.from.value[0].address) ? m.from.value[0].address.toLowerCase() : addr(fromRaw);
  const from_name = (m.from && m.from.value && m.from.value[0] && m.from.value[0].name) || nameOf(fromRaw) || from_email;
  const subject = String(m.subject || pick(h.subject) || '(no subject)').slice(0, 200);
  const text = String(m.text || m.textPlain || m.snippet || '').replace(/\r/g, '').split(/\n(?:On .+wrote:|-----Original Message-----)/)[0].trim().slice(0, 3000);
  const listMail = Boolean(h['list-unsubscribe'] || h['list-id'] || (Array.isArray(m.labelIds) && m.labelIds.some((l) => /CATEGORY_(PROMOTIONS|SOCIAL|UPDATES|FORUMS)/.test(l))));
  const own = (b.own_addresses || []).map((x) => x.toLowerCase()).includes(from_email);

  let note = null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from_email)) note = 'no sender address';
  else if (AUTO.test(from_email)) note = `automated sender ${from_email}`;
  else if (listMail) note = `mailing list or promotion from ${from_email}`;
  else if (own) note = 'sent by our own address';
  else if (text.length < 5) note = `no readable text in "${subject}"`;
  if (note) return { json: { skip: true, brand_id: b.brand_id, agent_id: b.agent_id, note: `Email skipped: ${note}` } };

  const thread_id = m.threadId || m.thread_id || m.messageId || null;   // IMAP has no thread id: the Message-ID stands in
  return { json: { skip: false, brand_id: b.brand_id, agent_id: b.agent_id, url: b.runner_url, body: {
    brand_id: b.brand_id,
    agent_id: b.agent_id,
    task: `Draft a reply to ${from_name}'s email "${subject}".`,
    payload: {
      emails: [{ thread_id, from_name, from_email, subject, text, received_at: m.date || null }],
      force_meta: { to_email: from_email, to_name: from_name, thread_id, original_subject: subject, source_message_id: m.messageId || m.id || null },
    },
  } } };
});
