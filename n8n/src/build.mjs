// Builds importable n8n workflow JSON from src/<workflow>/*.js Code-node sources.
// Usage: node n8n/src/build.mjs   → writes n8n/workflows/00_Core/wf_pub_meta.json
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const code = (wf, f) => readFileSync(join(here, ['check_claim', 'result', 'summary', 'feed_result', 'feed_skipped'].includes(f) ? 'shared' : wf, `${f}.js`), 'utf8');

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

// ---------- shared helpers for the generic agent layer (0.5.0) ----------
const TG = { telegramApi: { id: '', name: 'Core · Telegram CEO bot' } };
const tgSend = (name, extra = {}) => ({
  name, type: 'n8n-nodes-base.telegram', typeVersion: 1.2, credentials: TG, onError: 'continueRegularOutput',
  parameters: { chatId: '={{ $json.chat_id }}', text: '={{ $json.text }}', ...extra,
    additionalFields: { appendAttribution: false, disable_web_page_preview: true, ...(extra.additionalFields || {}) } },
});
const supa = (name, opts) => http(name, { credType: 'supabaseApi', cred: CRED.supabase, ...opts });

// ---------- wf_agent_runner (AG-01…04, 08…16) ----------
{
  const R = 'wf_agent_runner';
  const SBR = cfg('supabase_url');
  const nodes = [
    { name: 'Webhook (ag-run)', type: 'n8n-nodes-base.webhook', typeVersion: 2, webhookId: randomUUID(), credentials: CRED.secret,
      parameters: { httpMethod: 'POST', path: 'ag-run', authentication: 'headerAuth', responseMode: 'responseNode', options: {} } },
    { name: 'Accepted (202)', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1,
      parameters: { respondWith: 'json', responseBody: "={{ { accepted: true, agent: $json.body.agent_id || null } }}", options: { responseCode: 202 } } },
    { name: 'Run test', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} },
    js('Test input', R, 'test_input'),
    js('Config', R, 'config'),
    ifNode('Valid request?', cond('={{ $json.ok }}', TRUE)),
    supa('Get context', { method: 'POST', url: `={{ ${SBR} }}/rest/v1/rpc/get_agent_context`,
      body: `{ p_brand: ${cfg('brand_id')}, p_agent: ${cfg('agent_id')} }` }),
    js('Build request', R, 'build_request'),
    ifNode('Request ok?', cond('={{ $json.ok }}', TRUE)),
    http('Call Claude', { method: 'POST', url: `={{ ${cfg('anthropic_url')} }}`, credType: 'httpHeaderAuth',
      cred: { httpHeaderAuth: { id: '', name: 'Core · Anthropic' } }, headers: [['anthropic-version', '2023-06-01']], body: '$json.request' }),
    js('Parse output', R, 'parse_output'),
    ifNode('Parsed ok?', cond('={{ $json.ok }}', TRUE)),
    supa('Save items', { method: 'POST', url: `={{ ${SBR} }}/rest/v1/content_items`, headers: [['Prefer', 'return=representation']],
      body: '$json.rows' }),
    js('Saved', R, 'saved'),
    ifNode('Saved ok?', cond("={{ $('Saved').first().json.ok }}", TRUE)),
    ifNode('Notify CEO?', cond(`={{ ${cfg('notify')} }}`, TRUE)),
    tgSend('Send for approval', {
      replyMarkup: 'inlineKeyboard',
      inlineKeyboard: { rows: [{ row: { buttons: [
        { text: '={{ $json.approve_label }}', additionalFields: { callback_data: '=a:{{ $json.id }}' } },
        { text: '❌ Reject', additionalFields: { callback_data: '=r:{{ $json.id }}' } },
      ] } }] },
      additionalFields: { parse_mode: 'HTML' },
    }),
    js('Approval sent', R, 'approval_sent'),
    js('Run result', R, 'run_result'),
    ifNode('Log it?', cond('={{ $json.log }}', TRUE)),
    supa('Log agent run', { method: 'POST', url: `={{ ${SBR} }}/rest/v1/agent_runs`, headers: minimal, body: "$('Run result').first().json.run" }),
    supa('Log event', { method: 'POST', url: `={{ ${SBR} }}/rest/v1/events`, headers: minimal, body: "$('Run result').first().json.event" }),
    ifNode('Has work order?', cond("={{ !!$('Run result').first().json.work_order_id }}", TRUE)),
    supa('Update work order', { method: 'PATCH', url: `={{ ${SBR} }}/rest/v1/work_orders`, headers: minimal,
      query: [['id', "=eq.{{ $('Run result').first().json.work_order_id }}"]], body: "$('Run result').first().json.work_order_patch" }),
    ifNode('Failed?', cond("={{ !$('Run result').first().json.ok }}", TRUE)),
    { ...tgSend('Tell CEO it failed'), parameters: { chatId: "={{ $('Run result').first().json.chat_id }}",
      text: "={{ $('Run result').first().json.notice }}", additionalFields: { appendAttribution: false } } },
  ];
  const edges = [
    ['Webhook (ag-run)', 'Accepted (202)'], ['Accepted (202)', 'Config'], ['Run test', 'Test input'], ['Test input', 'Config'],
    ['Config', 'Valid request?'], ['Valid request?', 'Get context', 0], ['Valid request?', 'Run result', 1],
    ['Get context', 'Build request'], ['Build request', 'Request ok?'],
    ['Request ok?', 'Call Claude', 0], ['Request ok?', 'Run result', 1],
    ['Call Claude', 'Parse output'], ['Parse output', 'Parsed ok?'],
    ['Parsed ok?', 'Save items', 0], ['Parsed ok?', 'Run result', 1],
    ['Save items', 'Saved'], ['Saved', 'Saved ok?'],
    ['Saved ok?', 'Notify CEO?', 0], ['Saved ok?', 'Run result', 1],
    ['Notify CEO?', 'Send for approval', 0], ['Notify CEO?', 'Approval sent', 1],
    ['Send for approval', 'Approval sent'], ['Approval sent', 'Run result'],
    ['Run result', 'Log it?'], ['Log it?', 'Log agent run', 0], ['Log it?', 'Failed?', 1],
    ['Log agent run', 'Log event'], ['Log event', 'Has work order?'], ['Log event', 'Failed?'],
    ['Has work order?', 'Update work order', 0],
    ['Failed?', 'Tell CEO it failed', 0],
  ];
  emit(R, 'wf_agent_runner · Agent Runner for AG-01…04, 08…16 (00_Core)', nodes, edges, ['Webhook (ag-run)', 'Run test'],
    'US-01 goal to work orders, US-02 calendar, US-03 approval queue, US-05 visible errors, US-06 brand separation; one runner, brands differ only in data');
}

// ---------- wf_core_ceo_bot (approvals + /run from Telegram) ----------
{
  const C = 'wf_core_ceo_bot';
  const SBC = "'https://crxhjbilasvmemawgcsb.supabase.co'";
  const nodes = [
    { name: 'Telegram (CEO bot)', type: 'n8n-nodes-base.telegramTrigger', typeVersion: 1.2, webhookId: randomUUID(), credentials: TG,
      parameters: { updates: ['message', 'callback_query'], additionalFields: {} } },
    js('Parse update', C, 'parse_update'),
    switchNode('What to do', 'action', ['decide', 'run', 'reply'], 'ignore'),
    supa('Decide item', { method: 'POST', url: `={{ ${SBC} }}/rest/v1/rpc/decide_item`,
      body: "{ p_item: $json.content_item_id, p_decision: $json.decision, p_via: 'telegram', p_reason: $json.decision === 'rejected' ? 'Rejected from Telegram' : null }" }),
    js('Decided', C, 'decided'),
    { name: 'Answer button', type: 'n8n-nodes-base.telegram', typeVersion: 1.2, credentials: TG, onError: 'continueRegularOutput',
      parameters: { resource: 'callback', operation: 'answerQuery', queryId: "={{ $('Decided').first().json.callback_id }}",
        additionalFields: { text: "={{ $('Decided').first().json.toast }}" } } },
    { name: 'Update card', type: 'n8n-nodes-base.telegram', typeVersion: 1.2, credentials: TG, onError: 'continueRegularOutput',
      parameters: { resource: 'message', operation: 'editMessageText', messageType: 'message',
        chatId: "={{ $('Decided').first().json.chat_id }}", messageId: "={{ $('Decided').first().json.message_id }}",
        text: "={{ $('Decided').first().json.text }}", additionalFields: { disable_web_page_preview: true } } },
    ifNode('Make Gmail draft?', cond("={{ $('Decided').first().json.needs_draft }}", TRUE)),
    js('Draft request', C, 'draft_request'),
    http('Start email draft', { method: 'POST', url: '={{ $json.url }}', credType: 'httpHeaderAuth', cred: CRED.secret, body: '$json.body' }),
    js('Run request', C, 'run_request'),
    http('Start agent', { method: 'POST', url: '={{ $json.url }}', credType: 'httpHeaderAuth', cred: CRED.secret, body: '$json.body' }),
    js('Run reply', C, 'run_reply'),
    tgSend('Send run reply'),
    tgSend('Send help'),
  ];
  const edges = [
    ['Telegram (CEO bot)', 'Parse update'], ['Parse update', 'What to do'],
    ['What to do', 'Decide item', 0], ['What to do', 'Run request', 1], ['What to do', 'Send help', 2],
    ['Decide item', 'Decided'], ['Decided', 'Answer button'], ['Answer button', 'Update card'], ['Update card', 'Make Gmail draft?'],
    ['Make Gmail draft?', 'Draft request', 0], ['Draft request', 'Start email draft'],
    ['Run request', 'Start agent'], ['Start agent', 'Run reply'], ['Run reply', 'Send run reply'],
  ];
  emit(C, 'wf_core_ceo_bot · CEO Telegram bot: approvals and /run (00_Core)', nodes, edges, ['Telegram (CEO bot)'],
    'US-03 approve or reject on Telegram, US-01 start an agent from mobile; locked to the CEO chat id');
}

// ---------- wf_act_email_send (approved one-to-one emails → sent from the brand's Hostinger mailbox) ----------
// Approval is the human check (US-03): the CEO's "Approve & send" sends at once; a BCC copy lands in the brand mailbox.
{
  const E = 'wf_act_email_send';
  const SBE = cfg('supabase_url');
  const ITEME = "$('Check claim').first().json.item";
  const MAILBOXES = [['accelpro', 'AccelPro'], ['accelsmith', 'AccelSmith'], ['vividha', 'Vividha']];   // keys = preflight's mailbox
  const smtp = (label) => ({
    name: `Send · ${label}`, type: 'n8n-nodes-base.emailSend', typeVersion: 2.1, onError: 'continueRegularOutput',
    credentials: { smtp: { id: '', name: `${label} · Send` } },
    parameters: { resource: 'email', operation: 'send', fromEmail: '={{ $json.from }}', toEmail: '={{ $json.to }}',
      subject: '={{ $json.subject }}', emailFormat: 'both', text: '={{ $json.text }}', html: '={{ $json.html }}',
      options: { appendAttribution: false, bccEmail: '={{ $json.bcc }}', replyTo: '={{ $json.reply_to }}' } },
  });
  const nodes = [
    { name: 'Webhook (act-email-send)', type: 'n8n-nodes-base.webhook', typeVersion: 2, webhookId: randomUUID(), credentials: CRED.secret,
      parameters: { httpMethod: 'POST', path: 'act-email-send', authentication: 'headerAuth', responseMode: 'responseNode', options: {} } },
    { name: 'Accepted (202)', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1,
      parameters: { respondWith: 'json', responseBody: '={{ { accepted: true } }}', options: { responseCode: 202 } } },
    { name: 'Run test', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} },
    js('Test input', E, 'test_input'),
    js('Config', E, 'config'),
    supa('Claim item', { method: 'POST', url: `={{ ${SBE} }}/rest/v1/rpc/claim_for_publish`,
      body: `{ p_item: ${cfg('content_item_id')}, p_brand: ${cfg('brand_id')} }` }),
    js('Check claim', E, 'check_claim'),
    ifNode('Claimed?', cond('={{ $json.claimed }}', TRUE)),
    supa('Log skipped', { method: 'POST', url: `={{ ${SBE} }}/rest/v1/events`, headers: minimal,
      body: `{ brand_id: ${cfg('brand_id')}, source: ${cfg('agent_id')}, type: 'send_skipped', status: 'skipped', payload: { content_item_id: ${cfg('content_item_id')}, reason: $json.reason } }` }),
    js('Preflight', E, 'preflight'),
    ifNode('Preflight ok?', cond('={{ $json.ok }}', TRUE)),
    switchNode('Pick brand mailbox', 'mailbox', MAILBOXES.map(([b]) => b), 'no mailbox'),
    ...MAILBOXES.map(([, label]) => smtp(label)),
    js('No mailbox', E, 'no_mailbox'),
    js('Send result', E, 'send_result'),
    js('Result', E, 'result'),
    supa('Finish publish', { method: 'POST', url: `={{ ${SBE} }}/rest/v1/rpc/finish_publish`,
      body: `{ p_item: ${ITEME}.id, p_ok: $json.ok, p_url: $json.url, p_post_id: $json.post_id, p_error: $json.error }` }),
    js('Run summary', E, 'summary'),
    supa('Log agent run', { method: 'POST', url: `={{ ${SBE} }}/rest/v1/agent_runs`, headers: minimal, body: '$json.run' }),
    supa('Log event', { method: 'POST', url: `={{ ${SBE} }}/rest/v1/events`, headers: minimal, body: "$('Run summary').first().json.event" }),
  ];
  const edges = [
    ['Webhook (act-email-send)', 'Accepted (202)'], ['Accepted (202)', 'Config'], ['Run test', 'Test input'], ['Test input', 'Config'],
    ['Config', 'Claim item'], ['Claim item', 'Check claim'], ['Check claim', 'Claimed?'],
    ['Claimed?', 'Preflight', 0], ['Claimed?', 'Log skipped', 1],
    ['Preflight', 'Preflight ok?'], ['Preflight ok?', 'Pick brand mailbox', 0], ['Preflight ok?', 'Result', 1],
    ...MAILBOXES.map(([, label], i) => ['Pick brand mailbox', `Send · ${label}`, i]),
    ['Pick brand mailbox', 'No mailbox', MAILBOXES.length],
    ...MAILBOXES.map(([, label]) => [`Send · ${label}`, 'Send result']),
    ['Send result', 'Result'], ['No mailbox', 'Result'],
    ['Result', 'Finish publish'], ['Finish publish', 'Run summary'], ['Run summary', 'Log agent run'], ['Log agent run', 'Log event'],
  ];
  emit(E, 'wf_act_email_send · Approved emails sent from the brand mailbox (00_Core)', nodes, edges, ['Webhook (act-email-send)', 'Run test'],
    'US-03 sent only after the CEO approves, US-14 outreach, US-15 support replies, US-06 per-brand mailbox (Hostinger SMTP)');
}

// ---------- feeders (0.6.0): scheduled or inbox-triggered jobs that hand data to the Agent Runner ----------
// Shape: trigger → Config → gather → Build run → [skip?] → Start agent (POST ag-run) → Feed result → Log events.
const feedTail = (W) => ({
  nodes: [
    ifNode('Skip?', cond('={{ $json.skip }}', TRUE)),
    http('Start agent', { method: 'POST', url: '={{ $json.url }}', credType: 'httpHeaderAuth', cred: CRED.secret, body: '$json.body' }),
    js('Feed result', W, 'feed_result'),
    js('Feed skipped', W, 'feed_skipped'),
    supa('Log started', { method: 'POST', url: "={{ 'https://crxhjbilasvmemawgcsb.supabase.co' }}/rest/v1/events", headers: minimal, body: '$json.events' }),
    supa('Log skipped', { method: 'POST', url: "={{ 'https://crxhjbilasvmemawgcsb.supabase.co' }}/rest/v1/events", headers: minimal, body: '$json.events' }),
  ],
  edges: [
    ['Build run', 'Skip?'], ['Skip?', 'Feed skipped', 0], ['Skip?', 'Start agent', 1],
    ['Start agent', 'Feed result'], ['Feed result', 'Log started'], ['Feed skipped', 'Log skipped'],
  ],
});
const schedule = (name, cronExpression) => ({ name, type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.2,
  parameters: { rule: { interval: [{ field: 'cronExpression', expression: cronExpression }] } } });
const manual = { name: 'Run test', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} };
// "Send now" webhook for a scheduled feeder (US-27): the Command Centre posts { brand_id } with the shared secret.
const sendNow = (W, path) => [
  { name: 'Send now', type: 'n8n-nodes-base.webhook', typeVersion: 2, webhookId: randomUUID(), credentials: CRED.secret,
    parameters: { httpMethod: 'POST', path, authentication: 'headerAuth', responseMode: 'onReceived', options: {} } },
  js('Send now input', W, 'send_now_input'),
];

// wf_feed_weekly_report → AG-11
{
  const W = 'wf_feed_weekly_report';
  const tail = feedTail(W);
  const nodes = [
    schedule('Every Monday 08:10 IST', '10 8 * * 1'),
    manual,
    ...sendNow(W, 'feed-weekly-report'),
    js('Config', W, 'config'),
    supa('Get metrics', { method: 'POST', url: "={{ $json.supabase_url }}/rest/v1/rpc/get_weekly_metrics",
      body: '{ p_brand: $json.brand_id, p_days: $json.days }' }),
    js('Build run', W, 'build_run'),
    ...tail.nodes,
  ];
  const edges = [
    ['Every Monday 08:10 IST', 'Config'], ['Run test', 'Config'], ['Send now', 'Send now input'], ['Send now input', 'Config'], ['Config', 'Get metrics'], ['Get metrics', 'Build run'],
    ...tail.edges,
  ];
  emit(W, 'wf_feed_weekly_report · Weekly numbers to AG-11 Analyst (00_Core)', nodes, edges, ['Every Monday 08:10 IST', 'Run test', 'Send now'],
    'US-18 weekly report: numbers from get_weekly_metrics, AG-11 writes the report, CEO approves; US-05 events');
}

// wf_feed_competitors → AG-13
{
  const W = 'wf_feed_competitors';
  const tail = feedTail(W);
  const nodes = [
    schedule('First Wednesday 08:20 IST', '20 8 * * 3'),
    manual,
    ...sendNow(W, 'feed-competitors'),
    js('Config', W, 'config'),
    supa('Get profile', { url: "={{ $json.supabase_url }}/rest/v1/brand_profiles",
      query: [['select', 'brand_id,competitors'], ['brand_id', '=eq.{{ $json.brand_id }}']] }),
    js('Plan sources', W, 'plan_sources'),
    ifNode('Fetch?', cond('={{ $json.fetch }}', TRUE)),
    { name: 'Fetch page', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, onError: 'continueRegularOutput',
      parameters: { method: 'GET', url: '={{ $json.url }}', sendHeaders: true,
        headerParameters: { parameters: [{ name: 'User-Agent', value: 'Mozilla/5.0 (compatible; VividhaResearch/1.0)' }, { name: 'Accept', value: 'text/html' }] },
        options: { timeout: 15000, redirect: { redirect: { maxRedirects: 5 } },
          response: { response: { fullResponse: true, neverError: true, responseFormat: 'text' } } } } },
    js('Build run', W, 'build_run'),
    ...tail.nodes,
  ];
  const edges = [
    ['First Wednesday 08:20 IST', 'Config'], ['Run test', 'Config'], ['Send now', 'Send now input'], ['Send now input', 'Config'], ['Config', 'Get profile'], ['Get profile', 'Plan sources'],
    ['Plan sources', 'Fetch?'], ['Fetch?', 'Fetch page', 0], ['Fetch?', 'Feed skipped', 1], ['Fetch page', 'Build run'],
    ...tail.edges,
  ];
  emit(W, 'wf_feed_competitors · Competitor pages to AG-13 Intelligence (00_Core)', nodes, edges, ['First Wednesday 08:20 IST', 'Run test', 'Send now'],
    'US-19 competitor brief with citations from fetched pages; US-05 events');
}

// wf_feed_support_inbox → AG-15 (one IMAP trigger + one "Brand · …" node per brand mailbox)
{
  const W = 'wf_feed_support_inbox';
  const tail = feedTail(W);
  const INBOXES = [['Vividha', 'brand_vividha'], ['AccelPro', 'brand_accelpro'], ['AccelSmith', 'brand_accelsmith']];
  const imap = (label) => ({ name: `New email · ${label}`, type: 'n8n-nodes-base.emailReadImap', typeVersion: 2.1,
    credentials: { imap: { id: '', name: `${label} · Inbox` } },
    // "Nothing": the mailbox keeps its read/unread state; n8n remembers the last message it handled (trackLastMessageId),
    // so every new email counts, even one already opened in webmail. Some mail hosts (Hostinger seen 10 Dec) send no
    // new-mail notice, so the connection is renewed every 2 minutes and each renewal checks for new mail.
    parameters: { mailbox: 'INBOX', postProcessAction: 'nothing', format: 'resolved', downloadAttachments: false,
      options: { customEmailConfig: '["ALL"]', trackLastMessageId: true, forceReconnect: 2 } } });
  const nodes = [
    ...INBOXES.map(([label]) => imap(label)),
    manual,
    js('Test input', W, 'test_input'),
    ...INBOXES.map(([label, file]) => js(`Brand · ${label}`, W, file)),
    js('Build run', W, 'build_run'),
    ...tail.nodes,
  ];
  const edges = [
    ...INBOXES.map(([label]) => [`New email · ${label}`, `Brand · ${label}`]),
    ['Run test', 'Test input'], ['Test input', 'Brand · AccelPro'],
    ...INBOXES.map(([label]) => [`Brand · ${label}`, 'Build run']),
    ...tail.edges,
  ];
  emit(W, 'wf_feed_support_inbox · Enquiry emails to AG-15 Support Desk (00_Core)', nodes, edges, [...INBOXES.map(([l]) => `New email · ${l}`), 'Run test'],
    'US-15 support replies drafted for approval, then sent from the brand mailbox; US-06 one inbox per brand (Hostinger IMAP)');
}

// wf_act_newsletter: approved AG-08 newsletter → Brevo draft campaign (never sent from n8n)
{
  const N = 'wf_act_newsletter';
  const SBN = cfg('supabase_url');
  const ITEMN = "$('Check claim').first().json.item";
  const nodes = [
    { name: 'Webhook (act-newsletter)', type: 'n8n-nodes-base.webhook', typeVersion: 2, webhookId: randomUUID(), credentials: CRED.secret,
      parameters: { httpMethod: 'POST', path: 'act-newsletter', authentication: 'headerAuth', responseMode: 'responseNode', options: {} } },
    { name: 'Accepted (202)', type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1,
      parameters: { respondWith: 'json', responseBody: '={{ { accepted: true } }}', options: { responseCode: 202 } } },
    manual,
    js('Test input', N, 'test_input'),
    js('Config', N, 'config'),
    supa('Claim item', { method: 'POST', url: `={{ ${SBN} }}/rest/v1/rpc/claim_for_publish`,
      body: `{ p_item: ${cfg('content_item_id')}, p_brand: ${cfg('brand_id')} }` }),
    js('Check claim', N, 'check_claim'),
    ifNode('Claimed?', cond('={{ $json.claimed }}', TRUE)),
    supa('Log skipped', { method: 'POST', url: `={{ ${SBN} }}/rest/v1/events`, headers: minimal,
      body: `{ brand_id: ${cfg('brand_id')}, source: 'AG-08', type: 'newsletter_skipped', status: 'skipped', payload: { content_item_id: ${cfg('content_item_id')}, reason: $json.reason } }` }),
    supa('Get Brevo settings', { url: `={{ ${SBN} }}/rest/v1/brand_profiles`,
      query: [['select', 'extras'], ['brand_id', `=eq.{{ ${ITEMN}.brand_id }}`]] }),
    js('Preflight', N, 'preflight'),
    ifNode('Preflight ok?', cond('={{ $json.ok }}', TRUE)),
    http('Create Brevo draft', { method: 'POST', url: `={{ ${cfg('brevo_url')} }}/emailCampaigns`, credType: 'httpHeaderAuth',
      cred: { httpHeaderAuth: { id: '', name: 'Core · Brevo' } }, headers: [['accept', 'application/json']], body: '$json.campaign' }),
    js('Campaign result', N, 'campaign_result'),
    ifNode('Send to list?', cond('={{ $json.ok && $json.send }}', TRUE)),
    http('Send campaign', { method: 'POST', url: `={{ ${cfg('brevo_url')} }}/emailCampaigns/{{ $json.post_id }}/sendNow`, credType: 'httpHeaderAuth',
      cred: { httpHeaderAuth: { id: '', name: 'Core · Brevo' } }, headers: [['accept', 'application/json']] }),
    js('Send result', N, 'send_result'),
    js('Result', N, 'result'),
    supa('Finish publish', { method: 'POST', url: `={{ ${SBN} }}/rest/v1/rpc/finish_publish`,
      body: `{ p_item: ${ITEMN}.id, p_ok: $json.ok, p_url: $json.url, p_post_id: $json.post_id, p_error: $json.error }` }),
    js('Run summary', N, 'summary'),
    supa('Log agent run', { method: 'POST', url: `={{ ${SBN} }}/rest/v1/agent_runs`, headers: minimal, body: '$json.run' }),
    supa('Log event', { method: 'POST', url: `={{ ${SBN} }}/rest/v1/events`, headers: minimal, body: "$('Run summary').first().json.event" }),
  ];
  const edges = [
    ['Webhook (act-newsletter)', 'Accepted (202)'], ['Accepted (202)', 'Config'], ['Run test', 'Test input'], ['Test input', 'Config'],
    ['Config', 'Claim item'], ['Claim item', 'Check claim'], ['Check claim', 'Claimed?'],
    ['Claimed?', 'Get Brevo settings', 0], ['Claimed?', 'Log skipped', 1],
    ['Get Brevo settings', 'Preflight'], ['Preflight', 'Preflight ok?'],
    ['Preflight ok?', 'Create Brevo draft', 0], ['Preflight ok?', 'Result', 1],
    ['Create Brevo draft', 'Campaign result'], ['Campaign result', 'Send to list?'],
    ['Send to list?', 'Send campaign', 0], ['Send to list?', 'Result', 1], ['Send campaign', 'Send result'], ['Send result', 'Result'],
    ['Result', 'Finish publish'], ['Finish publish', 'Run summary'], ['Run summary', 'Log agent run'], ['Log agent run', 'Log event'],
  ];
  emit(N, 'wf_act_newsletter · Approved newsletters to Brevo (00_Core)', nodes, edges, ['Webhook (act-newsletter)', 'Run test'],
    'US-20 newsletter as a Brevo campaign; US-28 sent to the list after CEO approval when the brand sets auto_send; US-03 nothing sent without approval');
}
