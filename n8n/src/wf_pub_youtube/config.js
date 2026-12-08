// AG-05 · Config — normalise the request and set run constants. Stories: US-04, US-06.
const SUPABASE_URL = 'https://crxhjbilasvmemawgcsb.supabase.co';
const YT_API = 'https://www.googleapis.com/youtube/v3';
const YT_UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const MAX_VIDEO_MB = 1024; // protects the server's memory; raise on a bigger VPS

const raw = $input.first().json;
const req = raw && typeof raw.body === 'object' && raw.body !== null ? raw.body : raw;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const brand = String(req.brand_id || '').trim();
const item = String(req.content_item_id || '').trim();
const errors = [];
if (!/^[a-z0-9_]+$/.test(brand)) errors.push('brand_id is missing or invalid');
if (!UUID.test(item)) errors.push('content_item_id is missing or not a UUID');

const now = new Date();
const ist = new Date(now.getTime() + 330 * 60000);
const todayStart = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60000);

return [{
  json: {
    agent_id: 'AG-05',
    ok: errors.length === 0,
    error: errors.length ? errors.join('; ') : null,
    brand_id: brand,
    content_item_id: item,
    work_order_id: UUID.test(String(req.work_order_id || '')) ? req.work_order_id : null,
    supabase_url: SUPABASE_URL,
    yt_api: YT_API,
    yt_upload: YT_UPLOAD,
    max_video_mb: MAX_VIDEO_MB,
    started_at: now.toISOString(),
    today_start: todayStart.toISOString(),
  },
}];
