// Newsletter · Send result — Brevo answers 204 when the campaign is queued for sending to its list. Story: US-28.
const r = $input.first().json;
const c = $('Campaign result').first().json;
if (r.statusCode === 204 || r.statusCode === 200) {
  return [{ json: { ok: true, post_id: c.post_id, url: `https://app.brevo.com/marketing-campaign/report/${c.post_id}` } }];
}
const msg = r.body && (r.body.message || r.body.code) ? `${r.body.code || ''} ${r.body.message || ''}`.trim() : JSON.stringify(r.body || '').slice(0, 300);
return [{ json: { ok: false, error: `Campaign ${c.post_id} was created in Brevo but not sent (HTTP ${r.statusCode}): ${msg}. Open it in Brevo to send it.` } }];
