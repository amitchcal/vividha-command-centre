// Email draft · Draft result — Gmail returns the draft id; the "url" opens the Drafts folder.
const j = $input.first().json;
if (j.error) return [{ json: { ok: false, error: `Gmail: ${typeof j.error === 'string' ? j.error : (j.error.message || JSON.stringify(j.error))}` } }];
if (!j.id) return [{ json: { ok: false, error: `Gmail returned no draft id: ${JSON.stringify(j).slice(0, 300)}` } }];
return [{ json: { ok: true, url: 'https://mail.google.com/mail/u/0/#drafts', post_id: j.id } }];
