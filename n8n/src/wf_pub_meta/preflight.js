// AG-06 · Preflight — channel set-up, daily limit and content checks before calling Meta. US-04, NFR-Limits.
const { item } = $('Check claim').first().json;
const ch = $('Get Meta channels').first().json;
const today = $input.first().json;
const fail = (error) => [{ json: { ok: false, error } }];

if (!['facebook', 'instagram'].includes(item.channel)) {
  return fail(`AG-06 publishes Facebook and Instagram only; this item's channel is "${item.channel}"`);
}
if (ch.statusCode !== 200 || !Array.isArray(ch.body)) return fail(`Could not read channels: HTTP ${ch.statusCode}`);

const fb = ch.body.find((c) => c.platform === 'facebook');
const ig = ch.body.find((c) => c.platform === 'instagram');
const target = item.channel === 'facebook' ? fb : ig;
if (!target) return fail(`No ${item.channel} channel is set up for brand "${item.brand_id}"`);
if (target.status === 'disabled') return fail(`The ${item.channel} channel for "${item.brand_id}" is disabled`);
if (!fb || !fb.account_ref) return fail('Facebook Page ID is missing: set channels.account_ref for platform "facebook"');
if (item.channel === 'instagram' && !ig.account_ref) {
  return fail('Instagram user ID is missing: set channels.account_ref for platform "instagram"');
}

const used = today.statusCode === 200 && Array.isArray(today.body) ? today.body.length : 0;
if (target.daily_limit != null && used >= target.daily_limit) {
  return fail(`Daily limit reached for ${item.channel}: ${used} of ${target.daily_limit} posts already published today (IST)`);
}

// Content
const media = (Array.isArray(item.media_refs) ? item.media_refs : []).filter((m) => m && m.url);
if (media.length > 1 || item.type === 'carousel') return fail('Carousels are not supported in v1: attach one image or one video');
const first = media[0] || null;
if (first && !/^https:\/\//i.test(first.url)) return fail('Media URL must be a public https link');
const kind = first ? (first.kind || (/\.(mp4|mov|m4v)(\?|$)/i.test(first.url) ? 'video' : 'image')) : null;

const tagList = (Array.isArray(item.hashtags) ? item.hashtags : []).map((t) => (String(t).startsWith('#') ? t : `#${t}`));
const text = [item.body || '', tagList.join(' ')].filter(Boolean).join('\n\n').trim();

let plan;
if (item.channel === 'facebook') {
  if (!text && !first) return fail('Nothing to post: the item has no text and no media');
  if (!first) plan = { edge: 'feed', body: { message: text } };
  else if (kind === 'video') plan = { edge: 'videos', body: { file_url: first.url, description: text } };
  else plan = { edge: 'photos', body: { url: first.url, caption: text } };
} else {
  if (!first) return fail('Instagram needs one image or one video');
  if (text.length > 2200) return fail(`Instagram caption is ${text.length} characters; the limit is 2,200`);
  if (tagList.length > 30) return fail(`Instagram allows 30 hashtags; this item has ${tagList.length}`);
  plan = kind === 'video'
    ? { edge: 'media', body: { media_type: 'REELS', video_url: first.url, caption: text } }
    : { edge: 'media', body: { image_url: first.url, caption: text } };
}

return [{
  json: {
    ok: true,
    brand_id: item.brand_id,
    channel: item.channel,
    page_id: String(fb.account_ref),
    ig_user_id: ig && ig.account_ref ? String(ig.account_ref) : null,
    plan,
    used_today: used,
  },
}];
