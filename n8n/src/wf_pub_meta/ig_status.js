// AG-06 · Instagram status — poll until the container is ready. Reels can take minutes.
// next = publish | wait | fail. Max 30 checks x 10 s = 5 minutes.
const MAX_CHECKS = 30;
const c = $('Instagram container').first().json;
const r = $input.first().json;
const attempt = $runIndex + 1;
const e = r.body && r.body.error;

if (r.statusCode !== 200 || e) {
  return [{ json: { next: 'fail', ok: false, error: e ? `Meta error ${e.code || ''}: ${e.message}` : `Meta HTTP ${r.statusCode}` } }];
}
const s = r.body.status_code;
if (s === 'FINISHED') return [{ json: { next: 'publish', ok: true, container_id: c.container_id } }];
if (s === 'ERROR' || s === 'EXPIRED') {
  return [{ json: { next: 'fail', ok: false, error: `Instagram could not process the media (${s}): ${r.body.status || 'no detail'}` } }];
}
if (attempt >= MAX_CHECKS) {
  return [{ json: { next: 'fail', ok: false, error: `Instagram was still processing after ${MAX_CHECKS} checks (last status ${s})` } }];
}
return [{ json: { next: 'wait', ok: true, attempt } }];
