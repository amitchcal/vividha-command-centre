// AG-05 · Upload session — YouTube returned a resumable upload address. Brand-agnostic (copy per brand unchanged).
const r = $input.first().json;
const e = r.body && r.body.error;
const location = (r.headers || {}).location;
if (r.statusCode !== 200 || !location) {
  return [{ json: { ok: false, error: e ? `YouTube error ${e.code}: ${e.message}` : `YouTube HTTP ${r.statusCode}: no upload address` } }];
}
return [{ json: { ok: true, upload_url: location }, binary: $('Video check').first().binary }];
