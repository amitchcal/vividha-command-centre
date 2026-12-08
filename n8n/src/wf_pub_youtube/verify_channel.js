// AG-05 · Verify channel — the brand's credential must be signed in to this exact channel.
// Blocks a wrong credential from uploading to another brand's channel. US-04, US-06.
// Brand-agnostic: uses only $input and shared nodes, so it can be copied into a new brand's group unchanged.
const pre = $('Preflight').first().json;
const r = $input.first().json;
const fail = (error) => [{ json: { ok: false, error } }];
const e = r.body && r.body.error;

if (r.statusCode !== 200) {
  return fail(`Could not read the YouTube channel for this credential: ${e ? `${e.code} ${e.message}` : `HTTP ${r.statusCode}`}`);
}
const items = (r.body && r.body.items) || [];
const ids = items.map((i) => i.id);
if (!ids.length) return fail('This Google sign-in has no YouTube channel. Reconnect the credential and choose the brand channel');
if (!ids.includes(pre.channel_id)) {
  return fail(`Brand check failed: the credential is signed in to channel ${ids.join(', ')}, but this brand's channel is ${pre.channel_id}`);
}
return [{ json: { ok: true }, binary: $('Video check').first().binary }];
