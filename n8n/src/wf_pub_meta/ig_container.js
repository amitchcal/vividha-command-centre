// AG-06 · Instagram container — step 1 of 2: Meta has accepted the media for processing. US-04.
const r = $input.first().json;
const e = r.body && r.body.error;
if (r.statusCode !== 200 || e || !r.body.id) {
  return [{ json: { ok: false, error: e ? `Meta error ${e.code || ''}: ${e.message}` : `Meta HTTP ${r.statusCode}: no container id` } }];
}
return [{ json: { ok: true, container_id: String(r.body.id) } }];
