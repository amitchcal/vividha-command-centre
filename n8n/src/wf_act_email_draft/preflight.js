// Email draft · Preflight — the claimed item must be an email with a recipient.
const item = $('Check claim').first().json.item;
const to = String((item.meta && item.meta.to_email) || '').trim();
const errors = [];
if (item.channel !== 'email') errors.push(`channel is "${item.channel}", not email`);
if (!['outreach_email', 'reply'].includes(item.type)) errors.push(`type "${item.type}" is not a draftable email`);
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) errors.push('meta.to_email is missing or not an email address');
return [{ json: { ok: errors.length === 0, error: errors.join('; ') || null, brand_id: item.brand_id,
  to, subject: item.title || '(no subject)', body: item.body,
  thread_id: (item.meta && item.meta.thread_id) || '' } }];  // replies stay in the customer's thread
