// AG-06 · Verify page — the credential must manage this exact Page (and its linked Instagram).
// Blocks a wrong credential from posting to another brand (blast-radius check). US-04, US-06.
const cfg = $('Config').first().json;
const pre = $('Preflight').first().json;
const r = $input.first().json;
const fail = (error) => [{ json: { ok: false, error } }];
const graphError = (res) => {
  const e = res.body && res.body.error;
  return e ? `Meta error ${e.code || ''}${e.error_subcode ? '/' + e.error_subcode : ''}: ${e.message}` : `Meta HTTP ${res.statusCode}`;
};

if (r.statusCode !== 200) return fail(`Could not open Page ${pre.page_id} with this credential. ${graphError(r)}`);
const token = r.body && r.body.access_token;
if (!token) {
  return fail(`The Meta credential cannot manage Page ${pre.page_id} (no Page token returned). `
    + 'Check the token has pages_manage_posts and the Page is assigned to it.');
}
if (r.body.id && String(r.body.id) !== pre.page_id) return fail(`Brand check failed: asked for Page ${pre.page_id}, got ${r.body.id}`);

if (pre.channel === 'instagram') {
  const linked = r.body.instagram_business_account && r.body.instagram_business_account.id;
  if (!linked) return fail(`Page ${pre.page_id} has no linked Instagram business account`);
  if (String(linked) !== pre.ig_user_id) {
    return fail(`Brand check failed: Page ${pre.page_id} is linked to Instagram ${linked}, but the channel is set to ${pre.ig_user_id}`);
  }
}

const target = pre.channel === 'facebook' ? pre.page_id : pre.ig_user_id;
return [{
  json: {
    ok: true,
    channel: pre.channel,
    request_url: `${cfg.graph_url}/${target}/${pre.plan.edge}`,
    request_body: { ...pre.plan.body, access_token: token },
    token,
  },
}];
