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

function prepare(dir) {
  const wf = JSON.parse(readFileSync(join(here, '..', 'workflows', '00_Core', 'wf_pub_meta.json'), 'utf8'));
  wf.id = 'agTestWf06';
  const ids = { supabaseApi: 'credSb', facebookGraphApi: 'credMeta', httpHeaderAuth: 'credHdr' };
  for (const n of wf.nodes) {
    if (n.name === 'Config') {
      n.parameters.jsCode = n.parameters.jsCode
        .replace("'https://crxhjbilasvmemawgcsb.supabase.co'", `'${MOCK}'`)
        .replace('`https://graph.facebook.com/${GRAPH_VERSION}`', '`' + MOCK + '/${GRAPH_VERSION}`');
    }
    if (n.name === 'Test input') n.parameters.jsCode = n.parameters.jsCode.replace('PASTE-CONTENT-ITEM-ID', ITEM);
    for (const [type, c] of Object.entries(n.credentials || {})) c.id = ids[type];
  }
  writeFileSync(join(dir, 'wf.json'), JSON.stringify(wf));
  writeFileSync(join(dir, 'creds.json'), JSON.stringify([
    { id: 'credSb', name: 'Core · Supabase', type: 'supabaseApi', data: { host: MOCK, serviceRole: 'test-service-key' } },
    { id: 'credMeta', name: 'AccelPro · Meta', type: 'facebookGraphApi', data: { accessToken: 'SYSTEM_USER_TOKEN' } },
    { id: 'credHdr', name: 'Core · Command Centre secret', type: 'httpHeaderAuth', data: { name: 'x-cc-secret', value: 'test' } },
  ]));
}

function runScenario(scenario) {
  const dir = `/tmp/n8n-e2e-${scenario}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  prepare(dir);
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
      out = execFileSync(N8N, ['execute', '--id=agTestWf06', '--rawOutput'], { env, encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] });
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
