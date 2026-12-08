// AG-05 · Video check — the video downloaded, is a video, and is within the size cap.
const cfg = $('Config').first().json;
const pre = $('Preflight').first().json;
const r = $input.first();
const fail = (error) => [{ json: { ok: false, brand_id: pre.brand_id, error } }];

if (r.json.statusCode !== 200) return fail(`Could not download the video: HTTP ${r.json.statusCode} from ${pre.video_url}`);
const bin = r.binary && r.binary.data;
if (!bin) return fail('The video download returned no file');
const mime = bin.mimeType || '';
if (!/^video\//.test(mime) && !/octet-stream/.test(mime)) return fail(`Downloaded file is not a video (type ${mime})`);

const len = Number((r.json.headers || {})['content-length'] || 0);
if (len && len > cfg.max_video_mb * 1024 * 1024) {
  return fail(`Video is ${(len / 1048576).toFixed(0)} MB; the limit on this server is ${cfg.max_video_mb} MB`);
}
return [{ json: { ok: true, brand_id: pre.brand_id, mime: /^video\//.test(mime) ? mime : 'video/*' }, binary: r.binary }];
