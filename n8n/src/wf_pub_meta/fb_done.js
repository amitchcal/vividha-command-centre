// AG-06 · Facebook done — add the public link. The post is already live, so a failed lookup is not a failure.
const prev = $('Facebook result').first().json;
const r = $input.first().json;
let url = r.statusCode === 200 && r.body ? r.body.permalink_url : null;
if (url && url.startsWith('/')) url = `https://www.facebook.com${url}`;
if (!url) url = `https://www.facebook.com/${prev.post_id}`;
return [{ json: { ok: true, post_id: prev.post_id, url } }];
