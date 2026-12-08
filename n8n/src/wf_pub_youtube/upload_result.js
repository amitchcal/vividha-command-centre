// AG-05 · Upload result — the video is on YouTube. Notes when YouTube forced it to private (unaudited project).
const pre = $('Preflight').first().json;
const r = $input.first().json;
const e = r.body && r.body.error;
if (![200, 201].includes(r.statusCode) || !r.body || !r.body.id) {
  return [{ json: { ok: false, error: e ? `YouTube error ${e.code}: ${e.message}` : `YouTube HTTP ${r.statusCode}: upload did not return a video id` } }];
}
const got = r.body.status && r.body.status.privacyStatus;
return [{
  json: {
    ok: true,
    post_id: r.body.id,
    url: `https://www.youtube.com/watch?v=${r.body.id}`,
    privacy: got || pre.privacy,
    note: got && got !== pre.privacy ? `Requested ${pre.privacy}, YouTube set ${got}` : null,
  },
}];
