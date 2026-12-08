// AG-06 · Facebook result — did the Page post succeed? Error text is kept verbatim (US-05).
const r = $input.first().json;
const e = r.body && r.body.error;
if (r.statusCode !== 200 || e) {
  return [{ json: { ok: false, error: e ? `Meta error ${e.code || ''}: ${e.message}` : `Meta HTTP ${r.statusCode}` } }];
}
const id = r.body.post_id || r.body.id;
if (!id) return [{ json: { ok: false, error: 'Facebook returned no post id' } }];
return [{ json: { ok: true, post_id: String(id) } }];
