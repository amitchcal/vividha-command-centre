// Email send · Send result — SMTP answers with a message id when the mail server accepted the email.
const j = $input.first().json;
if (j.error) return [{ json: { ok: false, error: `Mail server: ${typeof j.error === 'string' ? j.error : (j.error.message || JSON.stringify(j.error))}` } }];
const id = j.messageId || (j.response && String(j.response).slice(0, 120));
if (!id || (Array.isArray(j.rejected) && j.rejected.length)) {
  return [{ json: { ok: false, error: `The mail server did not accept the email: ${JSON.stringify(j).slice(0, 300)}` } }];
}
return [{ json: { ok: true, url: null, post_id: String(id) } }];
