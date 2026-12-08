// AG-06 · Instagram done — add the public link. The post is already live, so a failed lookup is not a failure.
const prev = $('Instagram publish').first().json;
const r = $input.first().json;
const url = r.statusCode === 200 && r.body && r.body.permalink ? r.body.permalink : null;
return [{ json: { ok: true, post_id: prev.post_id, url } }];
