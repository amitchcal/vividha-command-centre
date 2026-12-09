// Mock Supabase REST + Meta Graph API for end-to-end tests of wf_pub_meta (AG-06).
// SCENARIO env: fb_photo | ig_image | ig_mismatch | daily_limit | not_claimable | yt_upload | yt_mismatch | yt_no_video
//               run_ok | run_landing | run_bad_json | run_claude_error | run_agent_off (wf_agent_runner)
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';

const SCENARIO = process.env.SCENARIO || 'fb_photo';
const LOG = process.env.MOCK_LOG || '/tmp/mock-calls.json';
const calls = [];
let statusPolls = 0;

const YT = SCENARIO.startsWith('yt');
const YT_CHANNEL = 'UCtestchannel00000000000';
const item = {
  id: '11111111-1111-4111-8111-111111111111', brand_id: 'accelpro', type: YT ? 'video' : 'post', status: 'publishing',
  channel: YT ? 'youtube' : SCENARIO.startsWith('ig') ? 'instagram' : 'facebook',
  title: 'Three AI habits for project managers',
  body: 'Three ways project managers use AI every morning.', hashtags: ['AIforPM', '#AccelPro'], ai_label: true,
  media_refs: YT && SCENARIO !== 'yt_no_video'
    ? [{ url: 'http://127.0.0.1:4010/files/test.mp4', kind: 'video' }]
    : [{ url: 'https://cdn.example.com/test.jpg', kind: 'image' }],
};

// ---------- Agent Runner (wf_agent_runner) ----------
const RUN = SCENARIO.startsWith('run');
const ctx = {
  brand: { id: 'accelpro', name: 'AccelPro Academy', domain: 'accelpro.academy', theme: { gold: '#d4aa22' } },
  profile: { brand_id: 'accelpro', tagline: 'Modern capability. Real momentum.', audience: 'Non-technical managers', voice: 'Clear and practical',
    tone: 'professional', hinglish: false, locale: 'en-IN', currency: 'INR', timezone: 'Asia/Kolkata', spelling: 'en-GB',
    pillars: ['AI for leaders'], offers: [{ name: 'AI for Non-Technical Executives and Managers' }], proof: ['25 years in IT'],
    ctas: [{ label: 'Book a fit conversation', url: 'https://accelpro.academy' }], banned_words: ['game-changer'], posting_limits: { linkedin: 1 }, extras: {} },
  agent: { id: SCENARIO === 'run_landing' ? 'AG-12' : 'AG-02', name: SCENARIO === 'run_landing' ? 'Landing Page Builder' : 'Content Writer', enabled: SCENARIO !== 'run_agent_off' },
  prompt: { id: 'p1', version: 'v1', system_prompt: 'You are the writer.', task_template: 'Write: {{task}}\nInput: {{payload}}',
    output_rules: 'One item per post.', model: 'claude-sonnet-5-5', max_tokens: 2000, temperature: 0.6 },
};
const claudeItems = SCENARIO === 'run_landing'
  ? { summary: 'Landing page for the executive course', items: [{ channel: 'web', type: 'landing_page', title: 'AI for Executives', slug: 'AI for Executives!',
      body: 'A page for busy managers.', meta: { sections: { hero: { headline: 'Lead with AI' } } } }] }
  : { summary: 'Two LinkedIn posts', items: [
      { channel: 'linkedin', type: 'post', title: null, body: 'AI is a game-changer for reviews. Here is how.', hashtags: ['#AI', 'Leadership'], scheduled_at: '2026-12-10T09:30:00+05:30' },
      { channel: 'linkedin', type: 'post', title: null, body: 'Second post body.', hashtags: [] },
      { channel: 'tiktok', type: 'post', body: 'unsupported channel' } ] };
const claudeReply = () => {
  if (SCENARIO === 'run_claude_error') return [529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }];
  const text = SCENARIO === 'run_bad_json' ? 'Sure! Here are some posts: hooks and ideas.' : '```json\n' + JSON.stringify(claudeItems) + '\n```';
  return [200, { id: 'msg1', model: 'claude-sonnet-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 900, output_tokens: 400 } }];
};
let seq = 0;

const routes = {
  'POST /rest/v1/rpc/get_agent_context': () => [200, ctx],
  'POST /v1/messages': () => claudeReply(),
  'POST /botTGTOKEN/sendMessage': () => [200, { ok: true, result: { message_id: ++seq } }],
  'PATCH /rest/v1/work_orders': () => [204, null],
  'POST /rest/v1/rpc/claim_for_publish': () => [200, SCENARIO === 'not_claimable' ? [] : [item]],
  'GET /rest/v1/channels': () => YT ? [200, [{ platform: 'youtube', account_ref: YT_CHANNEL, status: 'pending_approval', daily_limit: 1 }]] : [200, [
    { platform: 'facebook', account_ref: '111', status: 'pending_approval', daily_limit: 2 },
    { platform: 'instagram', account_ref: SCENARIO === 'ig_mismatch' ? '999' : '222', status: 'pending_approval', daily_limit: 2 },
  ]],
  'POST /rest/v1/content_items': (body) => [201, (Array.isArray(body) ? body : [body]).map((r, i) => ({ ...r, id: `22222222-2222-4222-8222-22222222222${i}` }))],
  'GET /rest/v1/content_items': () => [200, SCENARIO === 'daily_limit' ? [{ id: 'a' }, { id: 'b' }] : []],
  'POST /rest/v1/rpc/finish_publish': () => [204, null],
  'POST /rest/v1/agent_runs': () => [201, null],
  'POST /rest/v1/events': () => [201, null],
  'GET /v26.0/111': () => [200, { id: '111', access_token: 'PAGE_TOKEN', instagram_business_account: { id: '222' } }],
  'POST /v26.0/111/photos': () => [200, { id: 'photo1', post_id: '111_999' }],
  'GET /v26.0/111_999': () => [200, { permalink_url: 'https://www.facebook.com/111/posts/999', id: '111_999' }],
  'POST /v26.0/222/media': () => [200, { id: 'cont1' }],
  'GET /v26.0/cont1': () => [200, { status_code: ++statusPolls < 2 ? 'IN_PROGRESS' : 'FINISHED', id: 'cont1' }],
  'POST /v26.0/222/media_publish': () => [200, { id: 'media1' }],
  'GET /v26.0/media1': () => [200, { permalink: 'https://www.instagram.com/p/TEST/', id: 'media1' }],
  'GET /files/test.mp4': () => [200, Buffer.from('FAKE-MP4-BYTES-0123456789'), { 'content-type': 'video/mp4' }],
  'GET /youtube/v3/channels': () => [200, { items: [{ id: SCENARIO === 'yt_mismatch' ? 'UCotherchan0000000000000' : YT_CHANNEL }] }],
  'POST /upload/youtube/v3/videos': () => [200, null, { location: 'http://127.0.0.1:4010/upload/session/abc' }],
  'PUT /upload/session/abc': () => [200, { id: 'vid123', status: { privacyStatus: 'private' }, snippet: { channelId: YT_CHANNEL } }],
};

createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const key = `${req.method} ${url.pathname}`;
    const raw = Buffer.concat(chunks).toString('utf8');
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = { raw_length: raw.length, raw_head: raw.slice(0, 40) }; }
    calls.push({ key, query: Object.fromEntries(url.searchParams), body, apikey: req.headers.apikey || null,
      auth: req.headers.authorization || null, ctype: req.headers['content-type'] || null, uptype: req.headers['x-upload-content-type'] || null, xkey: req.headers['x-api-key'] || null, aver: req.headers['anthropic-version'] || null });
    writeFileSync(LOG, JSON.stringify(calls, null, 2));
    const route = routes[key];
    const [status, out, headers = {}] = route ? route(body) : [404, { error: { message: `mock: no route ${key}` } }];
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(out == null ? '' : Buffer.isBuffer(out) ? out : JSON.stringify(out));
  });
}).listen(4010, '127.0.0.1', () => console.log(`mock listening, scenario=${SCENARIO}`));
