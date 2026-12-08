// Builds importable n8n workflow JSON from src/<workflow>/*.js Code-node sources.
// Usage: node n8n/src/build.mjs   → writes n8n/workflows/00_Core/wf_pub_meta.json
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const code = (wf, f) => readFileSync(join(here, ['check_claim', 'result', 'summary'].includes(f) ? 'shared' : wf, `${f}.js`), 'utf8');

// ---------- node helpers ----------
const CRED = {
  supabase: { supabaseApi: { id: '', name: 'Core · Supabase' } },
  meta: (brand) => ({ facebookGraphApi: { id: '', name: `${brand} · Meta` } }),
  secret: { httpHeaderAuth: { id: '', name: 'Core · Command Centre secret' } },
};
const RESPONSE = { response: { response: { fullResponse: true, neverError: true } } };
const cfg = (k) => `$('Config').first().json.${k}`;

function http(name, { method = 'GET', url, query, body, headers, cred, credType }) {
  const p = { method, url, options: RESPONSE };
  if (credType) Object.assign(p, { authentication: 'predefinedCredentialType', nodeCredentialType: credType });
  if (query) Object.assign(p, { sendQuery: true, queryParameters: { parameters: query.map(([n, v]) => ({ name: n, value: v })) } });
  if (headers) Object.assign(p, { sendHeaders: true, headerParameters: { parameters: headers.map(([n, v]) => ({ name: n, value: v })) } });
  if (body) Object.assign(p, { sendBody: true, specifyBody: 'json', jsonBody: `={{ JSON.stringify(${body}) }}` });
  return { name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, parameters: p, ...(cred ? { credentials: cred } : {}) };
}
const js = (name, wf, file) => ({ name, type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { jsCode: code(wf, file) } });
const cond = (left, operator, right = '') => ({ id: randomUUID(), leftValue: left, rightValue: right, operator });
const TRUE = { type: 'boolean', operation: 'true', singleValue: true };
const EQ = { type: 'string', operation: 'equals' };
const conditions = (c) => ({ options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 }, conditions: [c], combinator: 'and' });
const ifNode = (name, c) => ({ name, type: 'n8n-nodes-base.if', typeVersion: 2.2, parameters: { conditions: conditions(c), looseTypeValidation: true, options: {} } });
const switchNode = (name, field, keys, fallback) => ({
  name, type: 'n8n-nodes-base.switch', typeVersion: 3.2,
  parameters: {
    rules: { values: keys.map((k) => ({ conditions: conditions(cond(`={{ $json.${field} }}`, EQ, k)), renameOutput: true, outputKey: k })) },
    options: fallback ? { fallbackOutput: 'extra', renameFallbackOutput: fallback } : {},
  },
});

// ---------- wf_pub_meta (AG-06) ----------
const W = 'wf_pub_meta';
const SB = cfg('supabase_url');
const G = cfg('graph_url');
const TOKEN = "$('Verify page').first().json.token";
const ITEM = "$('Check claim').first().json.item";
const PRE = "$('Preflight').first().json";
const minimal = [['Prefer', 'return=minimal']];

const metaNodes = [
  { name: 'Webhook (AG-06)', type: 'n8n-nodes-base.webhook', typeVersion: 2, webhookId: randomUUID(), credentials: CRED.secret,
    parameters: { httpMethod: 'POST', path: 'ag-06', authentication: 'headerAuth', responseMode: 'responseNode', options: {} } },
  { name: 'Accepted (202)', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1,
    parameters: { respondWith: 'json', responseBody: "={{ { accepted: true, agent: 'AG-06' } }}", options: { responseCode: 202 } } },
  { name: 'Run test', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} },
  js('Test input', W, 'test_input'),
  js('Config', W, 'config'),
  http('Claim item', { method: 'POST', url: `={{ ${SB} }}/rest/v1/rpc/claim_for_publish`, credType: 'supabaseApi', cred: CRED.supabase,
    body: `{ p_item: ${cfg('content_item_id')}, p_brand: ${cfg('brand_id')} }` }),
  js('Check claim', W, 'check_claim'),
  ifNode('Claimed?', cond('={{ $json.claimed }}', TRUE)),
  http('Log skipped', { method: 'POST', url: `={{ ${SB} }}/rest/v1/events`, credType: 'supabaseApi', cred: CRED.supabase, headers: minimal,
    body: `{ brand_id: ${cfg('brand_id')}, source: ${cfg('agent_id')}, work_order_id: ${cfg('work_order_id')}, type: 'publish_skipped', status: 'skipped', payload: { content_item_id: ${cfg('content_item_id')}, reason: $json.reason } }` }),
  http('Get Meta channels', { url: `={{ ${SB} }}/rest/v1/channels`, credType: 'supabaseApi', cred: CRED.supabase,
    query: [['select', 'platform,account_ref,status,daily_limit'], ['brand_id', `=eq.{{ ${ITEM}.brand_id }}`], ['platform', 'in.(facebook,instagram)']] }),
  http('Published today', { url: `={{ ${SB} }}/rest/v1/content_items`, credType: 'supabaseApi', cred: CRED.supabase,
    query: [['select', 'id'], ['brand_id', `=eq.{{ ${ITEM}.brand_id }}`], ['channel', `=eq.{{ ${ITEM}.channel }}`],
      ['status', 'eq.published'], ['published_at', `=gte.{{ ${cfg('today_start')} }}`]] }),
  js('Preflight', W, 'preflight'),
  ifNode('Preflight ok?', cond('={{ $json.ok }}', TRUE)),
  switchNode('Pick brand credential', 'brand_id', ['accelpro'], 'no credential'),
  http('Page token · AccelPro', { url: `={{ ${G} }}/{{ $json.page_id }}`, credType: 'facebookGraphApi', cred: CRED.meta('AccelPro'),
    query: [['fields', 'id,access_token,instagram_business_account']] }),
  js('No credential', W, 'no_credential'),
  js('Verify page', W, 'verify_page'),
  ifNode('Verified?', cond('={{ $json.ok }}', TRUE)),
  ifNode('Facebook or Instagram?', cond('={{ $json.channel }}', EQ, 'facebook')),
  http('Publish to Facebook', { method: 'POST', url: '={{ $json.request_url }}', body: '$json.request_body' }),
  js('Facebook result', W, 'fb_result'),
  ifNode('Facebook ok?', cond('={{ $json.ok }}', TRUE)),
  http('Facebook permalink', { url: `={{ ${G} }}/{{ $json.post_id }}`, query: [['fields', 'permalink_url'], ['access_token', `={{ ${TOKEN} }}`]] }),
  js('Facebook done', W, 'fb_done'),
  http('Create Instagram container', { method: 'POST', url: '={{ $json.request_url }}', body: '$json.request_body' }),
  js('Instagram container', W, 'ig_container'),
  ifNode('Container ok?', cond('={{ $json.ok }}', TRUE)),
  { name: 'Wait 10 s', type: 'n8n-nodes-base.wait', typeVersion: 1.1, webhookId: randomUUID(), parameters: { amount: 10, unit: 'seconds' } },
  http('Container status', { url: `={{ ${G} }}/{{ $('Instagram container').first().json.container_id }}`,
    query: [['fields', 'status_code,status'], ['access_token', `={{ ${TOKEN} }}`]] }),
  js('Instagram status', W, 'ig_status'),
  switchNode('Next step', 'next', ['publish', 'wait', 'fail']),
  http('Publish Instagram', { method: 'POST', url: `={{ ${G} }}/{{ ${PRE}.ig_user_id }}/media_publish`,
    body: `{ creation_id: $('Instagram container').first().json.container_id, access_token: ${TOKEN} }` }),
  js('Instagram publish', W, 'ig_publish'),
  ifNode('Published ok?', cond('={{ $json.ok }}', TRUE)),
  http('Instagram permalink', { url: `={{ ${G} }}/{{ $json.post_id }}`, query: [['fields', 'permalink'], ['access_token', `={{ ${TOKEN} }}`]] }),
  js('Instagram done', W, 'ig_done'),
  js('Result', W, 'result'),
  http('Finish publish', { method: 'POST', url: `={{ ${SB} }}/rest/v1/rpc/finish_publish`, credType: 'supabaseApi', cred: CRED.supabase,
    body: `{ p_item: ${ITEM}.id, p_ok: $json.ok, p_url: $json.url, p_post_id: $json.post_id, p_error: $json.error }` }),
  js('Run summary', W, 'summary'),
  http('Log agent run', { method: 'POST', url: `={{ ${SB} }}/rest/v1/agent_runs`, credType: 'supabaseApi', cred: CRED.supabase, headers: minimal, body: '$json.run' }),
  http('Log event', { method: 'POST', url: `={{ ${SB} }}/rest/v1/events`, credType: 'supabaseApi', cred: CRED.supabase, headers: minimal,
    body: "$('Run summary').first().json.event" }),
];

// [from, to, fromOutput=0]
const metaEdges = [
  ['Webhook (AG-06)', 'Accepted (202)'], ['Accepted (202)', 'Config'], ['Run test', 'Test input'], ['Test input', 'Config'],
  ['Config', 'Claim item'], ['Claim item', 'Check claim'], ['Check claim', 'Claimed?'],
  ['Claimed?', 'Get Meta channels', 0], ['Claimed?', 'Log skipped', 1],
  ['Get Meta channels', 'Published today'], ['Published today', 'Preflight'], ['Preflight', 'Preflight ok?'],
  ['Preflight ok?', 'Pick brand credential', 0], ['Preflight ok?', 'Result', 1],
  ['Pick brand credential', 'Page token · AccelPro', 0], ['Pick brand credential', 'No credential', 1], ['No credential', 'Result'],
  ['Page token · AccelPro', 'Verify page'], ['Verify page', 'Verified?'],
  ['Verified?', 'Facebook or Instagram?', 0], ['Verified?', 'Result', 1],
  ['Facebook or Instagram?', 'Publish to Facebook', 0], ['Facebook or Instagram?', 'Create Instagram container', 1],
  ['Publish to Facebook', 'Facebook result'], ['Facebook result', 'Facebook ok?'],
  ['Facebook ok?', 'Facebook permalink', 0], ['Facebook ok?', 'Result', 1], ['Facebook permalink', 'Facebook done'], ['Facebook done', 'Result'],
  ['Create Instagram container', 'Instagram container'], ['Instagram container', 'Container ok?'],
  ['Container ok?', 'Wait 10 s', 0], ['Container ok?', 'Result', 1], ['Wait 10 s', 'Container status'], ['Container status', 'Instagram status'],
  ['Instagram status', 'Next step'], ['Next step', 'Publish Instagram', 0], ['Next step', 'Wait 10 s', 1], ['Next step', 'Result', 2],
  ['Publish Instagram', 'Instagram publish'], ['Instagram publish', 'Published ok?'],
  ['Published ok?', 'Instagram permalink', 0], ['Published ok?', 'Result', 1], ['Instagram permalink', 'Instagram done'], ['Instagram done', 'Result'],
  ['Result', 'Finish publish'], ['Finish publish', 'Run summary'], ['Run summary', 'Log agent run'], ['Log agent run', 'Log event'],
];

// ---------- emit ----------
function emit(file, name, nodes, edges, triggers, traceability) {
  const depth = Object.fromEntries(triggers.map((t) => [t, 0]));
  const queue = [...triggers];
  while (queue.length) {
    const a = queue.shift();
    for (const [from, to] of edges) if (from === a && depth[to] == null) { depth[to] = depth[a] + 1; queue.push(to); }
  }
  const rows = {};
  for (const n of nodes) {
    const d = depth[n.name] ?? 0;
    rows[d] = (rows[d] ?? -1) + 1;
    n.id = randomUUID();
    n.position = [d * 240, rows[d] * 200];
  }
  const names = new Set(nodes.map((n) => n.name));
  if (names.size !== nodes.length) throw new Error(`${file}: duplicate node names`);
  const connections = {};
  for (const [a, b, out = 0] of edges) {
    if (!names.has(a) || !names.has(b)) throw new Error(`${file}: unknown node in edge ${a} -> ${b}`);
    connections[a] ??= { main: [] };
    while (connections[a].main.length <= out) connections[a].main.push([]);
    connections[a].main[out].push({ node: b, type: 'main', index: 0 });
  }
  const workflow = {
    name, nodes, connections, pinData: {},
    settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'all', timezone: 'Asia/Kolkata' },
    meta: { traceability },
  };
  const out = join(here, '..', 'workflows', '00_Core', `${file}.json`);
  writeFileSync(out, JSON.stringify(workflow, null, 2) + '\n');
  console.log(`Wrote ${out}: ${nodes.length} nodes, ${edges.length} connections`);
}

emit('wf_pub_meta', 'wf_pub_meta · AG-06 Meta Publisher (00_Core)', metaNodes, metaEdges, ['Webhook (AG-06)', 'Run test'],
  'US-04 publish on schedule, US-05 visible errors, US-06 brand separation; NFR-Limits daily caps');

// ---------- wf_pub_youtube (AG-05) ----------
{
  const Y = 'wf_pub_youtube';
  const API = cfg('yt_api');
  const UP = cfg('yt_upload');
  const ytCred = (brand) => ({ youTubeOAuth2Api: { id: '', name: `${brand} · YouTube` } });
  const binaryRes = { response: { response: { fullResponse: true, neverError: true, responseFormat: 'file', outputPropertyName: 'data' } } };
  // Per-brand group: the three calls that need the brand's own Google sign-in.
  const group = (brand) => [
    http(`Check channel · ${brand}`, { url: `={{ ${API} }}/channels`, credType: 'youTubeOAuth2Api', cred: ytCred(brand),
      query: [['part', 'id'], ['mine', 'true']] }),
    js(`Verify channel · ${brand}`, Y, 'verify_channel'),
    ifNode(`Channel ok? · ${brand}`, cond('={{ $json.ok }}', TRUE)),
    http(`Start upload · ${brand}`, { method: 'POST', url: `={{ ${UP} }}/videos`, credType: 'youTubeOAuth2Api', cred: ytCred(brand),
      query: [['uploadType', 'resumable'], ['part', 'snippet,status']],
      headers: [['X-Upload-Content-Type', "={{ $('Video check').first().json.mime }}"]],
      body: "$('Preflight').first().json.metadata" }),
    js(`Upload session · ${brand}`, Y, 'upload_session'),
    ifNode(`Session ok? · ${brand}`, cond('={{ $json.ok }}', TRUE)),
    { name: `Upload video · ${brand}`, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, credentials: ytCred(brand),
      parameters: { method: 'PUT', url: '={{ $json.upload_url }}', authentication: 'predefinedCredentialType', nodeCredentialType: 'youTubeOAuth2Api',
        sendBody: true, contentType: 'binaryData', inputDataFieldName: 'data', options: RESPONSE } },
  ];
  const groupEdges = (brand) => [
    [`Check channel · ${brand}`, `Verify channel · ${brand}`], [`Verify channel · ${brand}`, `Channel ok? · ${brand}`],
    [`Channel ok? · ${brand}`, `Start upload · ${brand}`, 0], [`Channel ok? · ${brand}`, 'Result', 1],
    [`Start upload · ${brand}`, `Upload session · ${brand}`], [`Upload session · ${brand}`, `Session ok? · ${brand}`],
    [`Session ok? · ${brand}`, `Upload video · ${brand}`, 0], [`Session ok? · ${brand}`, 'Result', 1],
    [`Upload video · ${brand}`, 'Upload result'],
  ];

  const ITEMY = "$('Check claim').first().json.item";
  const nodes = [
    { name: 'Webhook (AG-05)', type: 'n8n-nodes-base.webhook', typeVersion: 2, webhookId: randomUUID(), credentials: CRED.secret,
      parameters: { httpMethod: 'POST', path: 'ag-05', authentication: 'headerAuth', responseMode: 'responseNode', options: {} } },
    { name: 'Accepted (202)', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1,
      parameters: { respondWith: 'json', responseBody: "={{ { accepted: true, agent: 'AG-05' } }}", options: { responseCode: 202 } } },
    { name: 'Run test', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} },
    js('Test input', Y, 'test_input'),
    js('Config', Y, 'config'),
    http('Claim item', { method: 'POST', url: `={{ ${SB} }}/rest/v1/rpc/claim_for_publish`, credType: 'supabaseApi', cred: CRED.supabase,
      body: `{ p_item: ${cfg('content_item_id')}, p_brand: ${cfg('brand_id')} }` }),
    js('Check claim', Y, 'check_claim'),
    ifNode('Claimed?', cond('={{ $json.claimed }}', TRUE)),
    http('Log skipped', { method: 'POST', url: `={{ ${SB} }}/rest/v1/events`, credType: 'supabaseApi', cred: CRED.supabase, headers: minimal,
      body: `{ brand_id: ${cfg('brand_id')}, source: ${cfg('agent_id')}, work_order_id: ${cfg('work_order_id')}, type: 'publish_skipped', status: 'skipped', payload: { content_item_id: ${cfg('content_item_id')}, reason: $json.reason } }` }),
    http('Get YouTube channel', { url: `={{ ${SB} }}/rest/v1/channels`, credType: 'supabaseApi', cred: CRED.supabase,
      query: [['select', 'platform,account_ref,status,daily_limit'], ['brand_id', `=eq.{{ ${ITEMY}.brand_id }}`], ['platform', 'eq.youtube']] }),
    http('Published today', { url: `={{ ${SB} }}/rest/v1/content_items`, credType: 'supabaseApi', cred: CRED.supabase,
      query: [['select', 'id'], ['brand_id', `=eq.{{ ${ITEMY}.brand_id }}`], ['channel', 'eq.youtube'],
        ['status', 'eq.published'], ['published_at', `=gte.{{ ${cfg('today_start')} }}`]] }),
    js('Preflight', Y, 'preflight'),
    ifNode('Preflight ok?', cond('={{ $json.ok }}', TRUE)),
    { name: 'Download video', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2,
      parameters: { method: 'GET', url: '={{ $json.video_url }}', options: binaryRes } },
    js('Video check', Y, 'video_check'),
    ifNode('Video ok?', cond('={{ $json.ok }}', TRUE)),
    switchNode('Pick brand credential', 'brand_id', ['accelpro'], 'no credential'),
    js('No credential', Y, 'no_credential'),
    ...group('AccelPro'),
    js('Upload result', Y, 'upload_result'),
    js('Result', Y, 'result'),
    http('Finish publish', { method: 'POST', url: `={{ ${SB} }}/rest/v1/rpc/finish_publish`, credType: 'supabaseApi', cred: CRED.supabase,
      body: `{ p_item: ${ITEMY}.id, p_ok: $json.ok, p_url: $json.url, p_post_id: $json.post_id, p_error: $json.error }` }),
    js('Run summary', Y, 'summary'),
    http('Log agent run', { method: 'POST', url: `={{ ${SB} }}/rest/v1/agent_runs`, credType: 'supabaseApi', cred: CRED.supabase, headers: minimal, body: '$json.run' }),
    http('Log event', { method: 'POST', url: `={{ ${SB} }}/rest/v1/events`, credType: 'supabaseApi', cred: CRED.supabase, headers: minimal,
      body: "$('Run summary').first().json.event" }),
  ];
  const edges = [
    ['Webhook (AG-05)', 'Accepted (202)'], ['Accepted (202)', 'Config'], ['Run test', 'Test input'], ['Test input', 'Config'],
    ['Config', 'Claim item'], ['Claim item', 'Check claim'], ['Check claim', 'Claimed?'],
    ['Claimed?', 'Get YouTube channel', 0], ['Claimed?', 'Log skipped', 1],
    ['Get YouTube channel', 'Published today'], ['Published today', 'Preflight'], ['Preflight', 'Preflight ok?'],
    ['Preflight ok?', 'Download video', 0], ['Preflight ok?', 'Result', 1],
    ['Download video', 'Video check'], ['Video check', 'Video ok?'],
    ['Video ok?', 'Pick brand credential', 0], ['Video ok?', 'Result', 1],
    ['Pick brand credential', 'Check channel · AccelPro', 0], ['Pick brand credential', 'No credential', 1], ['No credential', 'Result'],
    ...groupEdges('AccelPro'),
    ['Upload result', 'Result'],
    ['Result', 'Finish publish'], ['Finish publish', 'Run summary'], ['Run summary', 'Log agent run'], ['Log agent run', 'Log event'],
  ];
  emit(Y, 'wf_pub_youtube · AG-05 YouTube Publisher (00_Core)', nodes, edges, ['Webhook (AG-05)', 'Run test'],
    'US-04 publish on schedule, US-05 visible errors, US-06 brand separation; NFR-Limits daily caps; AI disclosure via containsSyntheticMedia');
}
