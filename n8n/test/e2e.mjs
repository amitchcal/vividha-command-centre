// End-to-end test: runs the real wf_pub_meta in a local n8n against mock-server.mjs.
// Usage: N8N_BIN=/path/to/n8n node n8n/test/e2e.mjs [scenario ...]
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const N8N = process.env.N8N_BIN;
const MOCK = 'http://127.0.0.1:4010';
const ITEM = '11111111-1111-4111-8111-111111111111';

function prepare(dir, file) {
  const wf = JSON.parse(readFileSync(join(here, '..', 'workflows', '00_Core', `${file}.json`), 'utf8'));
  wf.id = 'agTestWf';
  const ids = { supabaseApi: 'credSb', facebookGraphApi: 'credMeta', httpHeaderAuth: 'credHdr', youTubeOAuth2Api: 'credYt', telegramApi: 'credTg' };
  for (const n of wf.nodes) {
    if (n.name === 'Config') {
      n.parameters.jsCode = n.parameters.jsCode
        .replace("'https://crxhjbilasvmemawgcsb.supabase.co'", `'${MOCK}'`)
        .replace('`https://graph.facebook.com/${GRAPH_VERSION}`', '`' + MOCK + '/${GRAPH_VERSION}`')
        .replace("'https://www.googleapis.com/youtube/v3'", `'${MOCK}/youtube/v3'`)
        .replace("'https://www.googleapis.com/upload/youtube/v3'", `'${MOCK}/upload/youtube/v3'`)
        .replace("'https://api.anthropic.com/v1/messages'", `'${MOCK}/v1/messages'`);
    }
    if (n.name === 'Preflight') n.parameters.jsCode = n.parameters.jsCode.replace('/^https:\\/\\//i.test(video.url)', '/^https?:\\/\\//i.test(video.url)');
    if (n.name === 'Test input') n.parameters.jsCode = n.parameters.jsCode.replace('PASTE-CONTENT-ITEM-ID', ITEM)
      .replace("agent_id: 'AG-02'", file === 'wf_agent_runner' && process.env.RUN_AGENT ? `agent_id: '${process.env.RUN_AGENT}'` : "agent_id: 'AG-02'")
      .replace("payload: { channels: ['linkedin'] },", "payload: { channels: ['linkedin'] }, work_order_id: '33333333-3333-4333-8333-333333333333',");
    for (const [type, c] of Object.entries(n.credentials || {})) if (type === 'httpHeaderAuth' && c.name === 'Core · Anthropic') c.id = 'credAnth';
    for (const [type, c] of Object.entries(n.credentials || {})) if (!c.id) c.id = ids[type];
  }
  writeFileSync(join(dir, 'wf.json'), JSON.stringify(wf));
  writeFileSync(join(dir, 'creds.json'), JSON.stringify([
    { id: 'credSb', name: 'Core · Supabase', type: 'supabaseApi', data: { host: MOCK, serviceRole: 'test-service-key' } },
    { id: 'credMeta', name: 'AccelPro · Meta', type: 'facebookGraphApi', data: { accessToken: 'SYSTEM_USER_TOKEN' } },
    { id: 'credHdr', name: 'Core · Command Centre secret', type: 'httpHeaderAuth', data: { name: 'x-cc-secret', value: 'test' } },
    { id: 'credAnth', name: 'Core · Anthropic', type: 'httpHeaderAuth', data: { name: 'x-api-key', value: 'ANTHROPIC_KEY' } },
    { id: 'credTg', name: 'Core · Telegram CEO bot', type: 'telegramApi', data: { accessToken: 'TGTOKEN', baseUrl: MOCK } },
    { id: 'credYt', name: 'AccelPro · YouTube', type: 'youTubeOAuth2Api',
      data: { clientId: 'cid', clientSecret: 'csecret', oauthTokenData: { access_token: 'YT_TOKEN', token_type: 'Bearer', refresh_token: 'r', expires_in: 3599 } } },
  ]));
}

function runScenario(scenario) {
  const dir = `/tmp/n8n-e2e-${scenario}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  prepare(dir, scenario.startsWith('yt') ? 'wf_pub_youtube' : scenario.startsWith('run') ? 'wf_agent_runner' : 'wf_pub_meta');
  const env = { ...process.env, N8N_USER_FOLDER: dir, N8N_ENCRYPTION_KEY: 'e2e-test-key-0123456789', N8N_DIAGNOSTICS_ENABLED: 'false',
    DB_SQLITE_POOL_SIZE: '1', N8N_RUNNERS_ENABLED: 'true', N8N_LOG_LEVEL: 'warn' };
  execFileSync(N8N, ['import:credentials', `--input=${dir}/creds.json`], { env, stdio: 'pipe' });
  execFileSync(N8N, ['import:workflow', `--input=${dir}/wf.json`], { env, stdio: 'pipe' });

  const logFile = `${dir}/calls.json`;
  const mock = spawn('node', [join(here, 'mock-server.mjs')], { env: { ...process.env, SCENARIO: scenario, MOCK_LOG: logFile }, stdio: 'ignore' });
  try {
    execFileSync('sleep', ['1']);
    let out = '';
    try {
      out = execFileSync(N8N, ['execute', '--id=agTestWf', '--rawOutput'], { env, encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      out = (e.stdout || '') + (e.stderr || '');
    }
    const calls = JSON.parse(readFileSync(logFile, 'utf8'));
    return { calls, out };
  } finally {
    mock.kill();
  }
}

const has = (calls, key) => calls.filter((c) => c.key === key);
const finish = (calls) => has(calls, 'POST /rest/v1/rpc/finish_publish')[0]?.body;
const checks = {
  fb_photo: (c) => [
    ['Supabase calls carry the apikey header', c.filter((x) => x.key.startsWith('POST /rest') || x.key.startsWith('GET /rest')).every((x) => x.apikey)],
    ['Page token fetched with the brand credential', has(c, 'GET /v26.0/111')[0]?.query.access_token === 'SYSTEM_USER_TOKEN'],
    ['Photo posted with Page token, caption and hashtags', (() => { const b = has(c, 'POST /v26.0/111/photos')[0]?.body; return b?.access_token === 'PAGE_TOKEN' && b.url === 'https://cdn.example.com/test.jpg' && b.caption.includes('#AIforPM #AccelPro'); })()],
    ['finish_publish ok with permalink', finish(c)?.p_ok === true && finish(c)?.p_url === 'https://www.facebook.com/111/posts/999' && finish(c)?.p_post_id === '111_999'],
    ['agent_runs row success', has(c, 'POST /rest/v1/agent_runs')[0]?.body?.status === 'success'],
    ['event row success', has(c, 'POST /rest/v1/events')[0]?.body?.status === 'success'],
  ],
  ig_image: (c) => [
    ['Container created with image_url and Page token', (() => { const b = has(c, 'POST /v26.0/222/media')[0]?.body; return b?.image_url && b.access_token === 'PAGE_TOKEN'; })()],
    ['Polled status until FINISHED (2 checks)', has(c, 'GET /v26.0/cont1').length === 2],
    ['Published the container', has(c, 'POST /v26.0/222/media_publish')[0]?.body?.creation_id === 'cont1'],
    ['finish_publish ok with Instagram permalink', finish(c)?.p_ok === true && finish(c)?.p_url === 'https://www.instagram.com/p/TEST/'],
  ],
  ig_mismatch: (c) => [
    ['Nothing posted to Instagram', has(c, 'POST /v26.0/999/media').length === 0 && has(c, 'POST /v26.0/222/media').length === 0],
    ['finish_publish failed with brand-check message', finish(c)?.p_ok === false && /Brand check failed/.test(finish(c)?.p_error || '')],
    ['agent_runs row error', has(c, 'POST /rest/v1/agent_runs')[0]?.body?.status === 'error'],
  ],
  daily_limit: (c) => [
    ['No Meta call made', c.every((x) => !x.key.includes('/v26.0/'))],
    ['finish_publish failed with daily-limit message', finish(c)?.p_ok === false && /Daily limit reached/.test(finish(c)?.p_error || '')],
  ],
  yt_upload: (c) => [
    ['Channel checked with the brand credential', has(c, 'GET /youtube/v3/channels')[0]?.auth === 'Bearer YT_TOKEN'],
    ['Resumable session started with metadata', (() => { const x = has(c, 'POST /upload/youtube/v3/videos')[0]; const b = x?.body;
      return x?.query.uploadType === 'resumable' && b?.snippet?.title === 'Three AI habits for project managers' && b.snippet.categoryId === '27'
        && b.snippet.tags.includes('AIforPM') && b.status.privacyStatus === 'private' && b.status.containsSyntheticMedia === true && x.uptype === 'video/mp4'; })()],
    ['Video bytes uploaded to the session URL', (() => { const x = has(c, 'PUT /upload/session/abc')[0]; return x?.auth === 'Bearer YT_TOKEN' && x.body?.raw_head?.startsWith('FAKE-MP4'); })()],
    ['finish_publish ok with watch URL', finish(c)?.p_ok === true && finish(c)?.p_url === 'https://www.youtube.com/watch?v=vid123'],
    ['agent_runs row success as AG-05', (() => { const b = has(c, 'POST /rest/v1/agent_runs')[0]?.body; return b?.status === 'success' && b.agent_id === 'AG-05'; })()],
  ],
  yt_mismatch: (c) => [
    ['No upload started', has(c, 'POST /upload/youtube/v3/videos').length === 0],
    ['finish_publish failed with brand-check message', finish(c)?.p_ok === false && /Brand check failed/.test(finish(c)?.p_error || '')],
  ],
  yt_no_video: (c) => [
    ['No download and no YouTube call', c.every((x) => !x.key.includes('/files/') && !x.key.includes('youtube'))],
    ['finish_publish failed asking for a video', finish(c)?.p_ok === false && /needs one video/.test(finish(c)?.p_error || '')],
  ],
  run_ok: (c) => [
    ['Context loaded for brand + agent', (() => { const b = has(c, 'POST /rest/v1/rpc/get_agent_context')[0]?.body; return b?.p_brand === 'accelpro' && b.p_agent === 'AG-02'; })()],
    ['Claude called with key, version, brand profile and contract', (() => { const x = has(c, 'POST /v1/messages')[0]; const b = x?.body;
      return x && x.xkey === 'ANTHROPIC_KEY' && x.aver === '2023-06-01' && b?.model === 'claude-sonnet-5-5' && b.system.includes('# Brand: AccelPro Academy') && b.system.includes('Output contract')
        && b.messages[0].content.startsWith('Write: Three LinkedIn posts'); })()],
    ['Two valid items saved for approval, bad channel dropped', (() => { const b = has(c, 'POST /rest/v1/content_items')[0]?.body;
      return Array.isArray(b) && b.length === 2 && b.every((r) => r.status === 'needs_approval' && r.brand_id === 'accelpro' && r.agent_id === 'AG-02'); })()],
    ['Hashtags cleaned, schedule kept, banned word flagged', (() => { const r = has(c, 'POST /rest/v1/content_items')[0]?.body?.[0];
      return r?.hashtags.join(',') === 'AI,Leadership' && r.scheduled_at === '2026-12-10T04:00:00.000Z' && /game-changer/.test((r.meta.warnings || [])[0] || ''); })()],
    ['One Telegram approval card per item, with buttons', (() => { const t = has(c, 'POST /botTGTOKEN/sendMessage');
      return t.length === 2 && t.every((x) => JSON.stringify(x.body).includes('a:22222222')) && t[0].body.chat_id == '8697543681'; })()],
    ['agent_runs success with the saved ids', (() => { const b = has(c, 'POST /rest/v1/agent_runs')[0]?.body; return b?.status === 'success' && b.output.content_item_ids.length === 2; })()],
    ['Work order marked done', has(c, 'PATCH /rest/v1/work_orders')[0]?.body?.status === 'done'],
  ],
  run_landing: (c) => [
    ['Landing page saved on channel web with a clean unique slug', (() => { const r = has(c, 'POST /rest/v1/content_items')[0]?.body?.[0];
      return r?.channel === 'web' && r.type === 'landing_page' && /^ai-for-executives-[a-z0-9]{4}$/.test(r.slug || ''); })()],
    ['Approval card sent', has(c, 'POST /botTGTOKEN/sendMessage').length === 1],
  ],
  run_bad_json: (c) => [
    ['Nothing saved', has(c, 'POST /rest/v1/content_items').length === 0],
    ['agent_runs error explains the JSON problem', /not the agreed JSON/.test(has(c, 'POST /rest/v1/agent_runs')[0]?.body?.error || '')],
    ['CEO told it failed (no buttons)', (() => { const t = has(c, 'POST /botTGTOKEN/sendMessage'); return t.length === 1 && /failed/.test(t[0].body.text) && !JSON.stringify(t[0].body).includes('callback_data'); })()],
    ['Work order marked failed', has(c, 'PATCH /rest/v1/work_orders')[0]?.body?.status === 'failed'],
  ],
  run_claude_error: (c) => [
    ['Claude error reported verbatim', /HTTP 529.*overloaded_error: Overloaded/.test(has(c, 'POST /rest/v1/agent_runs')[0]?.body?.error || '')],
    ['Nothing saved', has(c, 'POST /rest/v1/content_items').length === 0],
  ],
  run_agent_off: (c) => [
    ['Claude not called', has(c, 'POST /v1/messages').length === 0],
    ['agent_runs error says switched off', /switched off/.test(has(c, 'POST /rest/v1/agent_runs')[0]?.body?.error || '')],
  ],
  not_claimable: (c) => [
    ['No Meta call and no finish_publish', c.every((x) => !x.key.includes('/v26.0/')) && !finish(c)],
    ['Skip logged as event', has(c, 'POST /rest/v1/events')[0]?.body?.type === 'publish_skipped'],
  ],
};

const scenarios = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(checks);
let failed = 0;
for (const s of scenarios) {
  const { calls, out } = runScenario(s);
  console.log(`\n== ${s} (${calls.length} API calls)`);
  for (const [label, pass] of checks[s](calls)) {
    console.log(`${pass ? '  PASS' : '  FAIL'}  ${label}`);
    if (!pass) failed++;
  }
  if (checks[s](calls).some(([, p]) => !p)) console.log('  calls:', calls.map((x) => x.key).join(' | '), '\n  n8n output:', out.slice(-1500));
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
