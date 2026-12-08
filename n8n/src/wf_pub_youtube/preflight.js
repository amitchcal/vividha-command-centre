// AG-05 · Preflight — channel set-up, daily limit and YouTube's metadata rules. US-04, NFR-Limits.
// Privacy: "public" only when the channel row is "connected" (set after the API audit); otherwise "private",
// because uploads from an unaudited project are locked to private anyway.
const { item } = $('Check claim').first().json;
const ch = $('Get YouTube channel').first().json;
const today = $input.first().json;
const fail = (error) => [{ json: { ok: false, error } }];

if (item.channel !== 'youtube') return fail(`AG-05 publishes YouTube only; this item's channel is "${item.channel}"`);
if (ch.statusCode !== 200 || !Array.isArray(ch.body)) return fail(`Could not read channels: HTTP ${ch.statusCode}`);
const yt = ch.body[0];
if (!yt) return fail(`No youtube channel is set up for brand "${item.brand_id}"`);
if (yt.status === 'disabled') return fail(`The youtube channel for "${item.brand_id}" is disabled`);
if (!yt.account_ref || !/^UC[\w-]{22}$/.test(yt.account_ref)) {
  return fail('YouTube channel ID is missing or invalid: set channels.account_ref (starts with UC, 24 characters)');
}

const used = today.statusCode === 200 && Array.isArray(today.body) ? today.body.length : 0;
if (yt.daily_limit != null && used >= yt.daily_limit) {
  return fail(`Daily limit reached for youtube: ${used} of ${yt.daily_limit} uploads already published today (IST)`);
}

const media = (Array.isArray(item.media_refs) ? item.media_refs : []).filter((m) => m && m.url);
const video = media.find((m) => m.kind === 'video' || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(m.url));
if (!video) return fail('YouTube needs one video (media_refs entry with kind "video")');
if (!/^https:\/\//i.test(video.url)) return fail('Video URL must be a public https link');

const clean = (s) => String(s || '').replace(/[<>]/g, '').trim();
const title = clean(item.title || String(item.body || '').split('\n')[0]);
if (!title) return fail('YouTube needs a title (content_items.title)');
if (title.length > 100) return fail(`Title is ${title.length} characters; YouTube allows 100`);

const tags = [...new Set((Array.isArray(item.hashtags) ? item.hashtags : [])
  .map((t) => clean(String(t).replace(/^#/, ''))).filter((t) => t.length > 1))];
const tagChars = tags.reduce((n, t) => n + t.length + (t.includes(' ') ? 2 : 0), 0) + Math.max(tags.length - 1, 0);
if (tagChars > 500) return fail(`Tags total ${tagChars} characters; YouTube allows 500`);

const description = clean([item.body || '', tags.map((t) => `#${t.replace(/\s+/g, '')}`).join(' ')].filter(Boolean).join('\n\n'));
if (description.length > 5000) return fail(`Description is ${description.length} characters; YouTube allows 5,000`);

const privacy = yt.status === 'connected' ? 'public' : 'private';
return [{
  json: {
    ok: true,
    brand_id: item.brand_id,
    channel_id: yt.account_ref,
    video_url: video.url,
    privacy,
    metadata: {
      snippet: { title, description, tags, categoryId: '27' }, // 27 = Education
      status: { privacyStatus: privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: item.ai_label !== false },
    },
  },
}];
