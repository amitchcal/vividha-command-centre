// Mock Supabase REST + Meta Graph API for end-to-end tests of wf_pub_meta (AG-06).
// SCENARIO env: fb_photo | ig_image | ig_mismatch | daily_limit | not_claimable
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';

const SCENARIO = process.env.SCENARIO || 'fb_photo';
const LOG = process.env.MOCK_LOG || '/tmp/mock-calls.json';
const calls = [];
let statusPolls = 0;

const item = {
  id: '11111111-1111-4111-8111-111111111111', brand_id: 'accelpro', type: 'post', status: 'publishing',
  channel: SCENARIO.startsWith('ig') ? 'instagram' : 'facebook',
  body: 'Three ways project managers use AI every morning.', hashtags: ['AIforPM', '#AccelPro'],
  media_refs: [{ url: 'https://cdn.example.com/test.jpg', kind: 'image' }],
};

const routes = {
  'POST /rest/v1/rpc/claim_for_publish': () => [200, SCENARIO === 'not_claimable' ? [] : [item]],
  'GET /rest/v1/channels': () => [200, [
    { platform: 'facebook', account_ref: '111', status: 'pending_approval', daily_limit: 2 },
    { platform: 'instagram', account_ref: SCENARIO === 'ig_mismatch' ? '999' : '222', status: 'pending_approval', daily_limit: 2 },
  ]],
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
};

createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    const key = `${req.method} ${url.pathname}`;
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
    calls.push({ key, query: Object.fromEntries(url.searchParams), body, apikey: req.headers.apikey || null, auth: req.headers.authorization || null });
    writeFileSync(LOG, JSON.stringify(calls, null, 2));
    const route = routes[key];
    const [status, out] = route ? route() : [404, { error: { message: `mock: no route ${key}` } }];
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(out == null ? '' : JSON.stringify(out));
  });
}).listen(4010, '127.0.0.1', () => console.log(`mock listening, scenario=${SCENARIO}`));
