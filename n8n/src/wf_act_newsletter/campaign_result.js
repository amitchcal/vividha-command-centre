// Newsletter · Campaign result — Brevo answers 201 { id } for a new draft campaign. Story: US-20.
const r = $input.first().json;
if (r.statusCode === 201 && r.body && r.body.id) {
  return [{ json: { ok: true, post_id: String(r.body.id), url: `https://app.brevo.com/marketing-campaign/edit/${r.body.id}` } }];
}
if (r.statusCode === 401) return [{ json: { ok: false, error: 'Brevo refused the API key: check the "Core · Brevo" credential (header api-key).' } }];
const msg = r.body && (r.body.message || r.body.code) ? `${r.body.code || ''} ${r.body.message || ''}`.trim() : JSON.stringify(r.body || '').slice(0, 300);
return [{ json: { ok: false, error: `Brevo could not create the campaign (HTTP ${r.statusCode}): ${msg}` } }];
