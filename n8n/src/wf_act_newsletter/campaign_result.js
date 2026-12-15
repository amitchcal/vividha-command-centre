// Newsletter · Campaign result — Brevo answers 201 { id } for a new draft campaign. Story: US-20.
const r = $input.first().json;
if (r.statusCode === 201 && r.body && r.body.id) {
  const send = $('Preflight').first().json.send === true;
  return [{ json: { ok: true, send, post_id: String(r.body.id), url: `https://app.brevo.com/marketing-campaign/edit/${r.body.id}` } }];
}
if (r.statusCode === 401) {
  const why = String((r.body && (r.body.message || r.body.code)) || '').slice(0, 200);
  const hint = /ip/i.test(why) ? 'Allow the n8n server IP in Brevo (Security → Authorized IPs), or turn IP blocking off.'
    : 'Check the "Core · Brevo" credential: header api-key, value = a Brevo API key (starts xkeysib-, not an SMTP key).';
  return [{ json: { ok: false, error: `Brevo refused the request${why ? `: ${why}` : ''}. ${hint}` } }];
}
const msg = r.body && (r.body.message || r.body.code) ? `${r.body.code || ''} ${r.body.message || ''}`.trim() : JSON.stringify(r.body || '').slice(0, 300);
return [{ json: { ok: false, error: `Brevo could not create the campaign (HTTP ${r.statusCode}): ${msg}` } }];
