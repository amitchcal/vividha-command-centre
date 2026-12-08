// AG-06 · Instagram publish — step 2 of 2: the post is live.
const r = $input.first().json;
const e = r.body && r.body.error;
if (r.statusCode !== 200 || e || !r.body.id) {
  return [{ json: { ok: false, error: e ? `Meta error ${e.code || ''}: ${e.message}` : `Meta HTTP ${r.statusCode}: no media id` } }];
}
return [{ json: { ok: true, post_id: String(r.body.id) } }];
