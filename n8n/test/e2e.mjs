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
  const text = readFileSync(join(here, '..', 'workflows', '00_Core', `${file}.json`), 'utf8')
    .replaceAll('https://crxhjbilasvmemawgcsb.supabase.co', MOCK)
    .replaceAll('https://radiant-snapdragon-793869.hostingersite.com/webhook', `${MOCK}/webhook`)
    .replaceAll('https://api.brevo.com/v3', `${MOCK}/brevo/v3`);
  const wf = JSON.parse(text);
  wf.id = 'agTestWf';
  const ids = { supabaseApi: 'credSb', facebookGraphApi: 'credMeta', httpHeaderAuth: 'credHdr', youTubeOAuth2Api: 'credYt', telegramApi: 'credTg', imap: 'credImap', smtp: 'credSmtp' };
  for (const n of wf.nodes) {
    if (n.name === 'Config') {
      n.parameters.jsCode = n.parameters.jsCode
        .replace("const BRANDS = ['vividha', 'accelpro'];", "const BRANDS = ['accelpro'];")   // feeders: one brand keeps the checks exact
        .replace("'https://crxhjbilasvmemawgcsb.supabase.co'", `'${MOCK}'`)
        .replace('`https://graph.facebook.com/${GRAPH_VERSION}`', '`' + MOCK + '/${GRAPH_VERSION}`')
        .replace("'https://www.googleapis.com/youtube/v3'", `'${MOCK}/youtube/v3'`)
        .replace("'https://www.googleapis.com/upload/youtube/v3'", `'${MOCK}/upload/youtube/v3'`)
        .replace("'https://api.anthropic.com/v1/messages'", `'${MOCK}/v1/messages'`);
    }
    if (n.name === 'Preflight') n.parameters.jsCode = n.parameters.jsCode.replace('/^https:\\/\\//i.test(video.url)', '/^https?:\\/\\//i.test(video.url)');
    if (n.name === 'Test input') n.parameters.jsCode = n.parameters.jsCode.replace('PASTE-CONTENT-ITEM-ID', ITEM)
      .replace("agent_id: 'AG-02'", file === 'wf_agent_runner' && process.env.RUN_AGENT ? `agent_id: '${process.env.RUN_AGENT}'` : "agent_id: 'AG-02'")
      .replace("payload: { channels: ['linkedin'] },", process.env.SCENARIO_NOW === 'run_force'
        ? "payload: { channels: ['linkedin'], force_meta: { to_email: 'pinned@example.com', thread_id: 't-9' } },"
        : "payload: { channels: ['linkedin'] }, work_order_id: '33333333-3333-4333-8333-333333333333',");
    for (const [type, c] of Object.entries(n.credentials || {})) if (type === 'httpHeaderAuth' && c.name === 'Core · Anthropic') c.id = 'credAnth';
    for (const [type, c] of Object.entries(n.credentials || {})) if (type === 'httpHeaderAuth' && c.name === 'Core · Brevo') c.id = 'credBrevo';
    for (const [type, c] of Object.entries(n.credentials || {})) if (!c.id) c.id = ids[type];
  }
  writeFileSync(join(dir, 'wf.json'), JSON.stringify(wf));
  writeFileSync(join(dir, 'creds.json'), JSON.stringify([
    { id: 'credSb', name: 'Core · Supabase', type: 'supabaseApi', data: { host: MOCK, serviceRole: 'test-service-key' } },
    { id: 'credMeta', name: 'AccelPro · Meta', type: 'facebookGraphApi', data: { accessToken: 'SYSTEM_USER_TOKEN' } },
    { id: 'credHdr', name: 'Core · Command Centre secret', type: 'httpHeaderAuth', data: { name: 'x-cc-secret', value: 'test' } },
    { id: 'credAnth', name: 'Core · Anthropic', type: 'httpHeaderAuth', data: { name: 'x-api-key', value: 'ANTHROPIC_KEY' } },
    { id: 'credBrevo', name: 'Core · Brevo', type: 'httpHeaderAuth', data: { name: 'api-key', value: 'BREVO_KEY' } },
    { id: 'credImap', name: 'AccelPro · Inbox', type: 'imap', data: { user: 'u', password: 'p', host: '127.0.0.1', port: 9993, secure: true } },
    { id: 'credSmtp', name: 'AccelPro · Send', type: 'smtp', data: { user: 'u', password: 'p', host: '127.0.0.1', port: 2525, secure: false } },
    { id: 'credTg', name: 'Core · Telegram CEO bot', type: 'telegramApi', data: { accessToken: 'TGTOKEN', baseUrl: MOCK } },
    { id: 'credYt', name: 'AccelPro · YouTube', type: 'youTubeOAuth2Api',
      data: { clientId: 'cid', clientSecret: 'csecret', oauthTokenData: { access_token: 'YT_TOKEN', token_type: 'Bearer', refresh_token: 'r', expires_in: 3599 } } },
  ]));
}

function runScenario(scenario) {
  const dir = `/tmp/n8n-e2e-${scenario}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const WF = [['yt', 'wf_pub_youtube'], ['run', 'wf_agent_runner'], ['feed_weekly', 'wf_feed_weekly_report'], ['feed_comp', 'wf_feed_competitors'],
    ['feed_inbox', 'wf_feed_support_inbox'], ['nl_', 'wf_act_newsletter'], ['mail', 'wf_act_email_send']];
  process.env.SCENARIO_NOW = scenario;
  if (scenario.startsWith('mail')) writeFileSync('/tmp/smtp-sink.jsonl', '');   // the SMTP sink (test/README) appends here
  prepare(dir, (WF.find(([p]) => scenario.startsWith(p)) || [null, 'wf_pub_meta'])[1]);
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
        && b.messages[0].content.startsWith('Write: Three LinkedIn posts') && !('temperature' in b); })()],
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
  run_force: (c) => [
    ['Pinned meta overrides the model (to_email, thread)', (() => { const r = has(c, 'POST /rest/v1/content_items')[0]?.body?.[0];
      return r?.meta?.to_email === 'pinned@example.com' && r.meta.thread_id === 't-9'; })()],
    ['force_meta and Brevo settings kept out of the prompt', (() => { const b = has(c, 'POST /v1/messages')[0]?.body;
      return b && !JSON.stringify(b).includes('pinned@example.com') && !b.system.includes('hidden@accelpro.academy') && b.system.includes('cta_style'); })()],
  ],
  feed_weekly: (c) => [
    ['Metrics read for AccelPro, 7 days', (() => { const b = has(c, 'POST /rest/v1/rpc/get_weekly_metrics')[0]?.body; return b?.p_brand === 'accelpro' && b.p_days === 7; })()],
    ['AG-11 started with the secret header and the numbers', (() => { const x = has(c, 'POST /webhook/ag-run')[0]; const b = x?.body;
      return x?.xcc === 'test' && b?.agent_id === 'AG-11' && b.brand_id === 'accelpro' && /Weekly marketing report, 3 Dec 2026 to 10 Dec 2026/.test(b.task) && b.payload.periods.current.content_published === 6; })()],
    ['Event logged: feed_started success', (() => { const b = has(c, 'POST /rest/v1/events')[0]?.body; return Array.isArray(b) && b[0]?.type === 'feed_started' && b[0].status === 'success' && b[0].source === 'AG-11'; })()],
  ],
  feed_comp: (c) => [
    ['Fetched the three competitor URLs (invalid one ignored)', ['GET /site/a', 'GET /site/b', 'GET /site/dead'].every((k) => has(c, k).length === 1)],
    ['AG-13 got 2 clean sources with URLs, dead page listed', (() => { const b = has(c, 'POST /webhook/ag-run')[0]?.body; const s = b?.payload?.sources || [];
      return b?.agent_id === 'AG-13' && s.length === 2 && s[0].url.endsWith('/site/a') && s[0].title === 'Rival A · AI for leaders'
        && /Rs 45,000/.test(s[0].text) && !/[<>]/.test(s[0].text) && !/do not read|color:red/.test(s[0].text)
        && b.payload.unreadable.length === 1 && /site\/dead \(HTTP 404\)/.test(b.payload.unreadable[0]); })()],
    ['Event logged: feed_started', has(c, 'POST /rest/v1/events')[0]?.body?.[0]?.type === 'feed_started'],
  ],
  feed_comp_none: (c) => [
    ['No agent started and no page fetched', has(c, 'POST /webhook/ag-run').length === 0 && c.every((x) => !x.key.includes('/site/'))],
    ['Skip logged with a clear note', (() => { const e = has(c, 'POST /rest/v1/events')[0]?.body?.[0]; return e?.type === 'feed_skipped' && /No tracked competitors/.test(e.payload.note); })()],
  ],
  feed_inbox: (c) => [
    ['Only the real enquiry goes to AG-15', has(c, 'POST /webhook/ag-run').length === 1],
    ['Recipient and thread pinned, email text passed', (() => { const b = has(c, 'POST /webhook/ag-run')[0]?.body;
      return b?.agent_id === 'AG-15' && b.payload.force_meta.to_email === 'priya.manager@example.com' && b.payload.force_meta.thread_id === 'test-thread-1'
        && /no coding background/.test(b.payload.emails[0].text) && /Priya Sharma/.test(b.task); })()],
    ['Digest skipped and logged', (() => { const all = has(c, 'POST /rest/v1/events').flatMap((x) => x.body || []);
      return all.some((e) => e.type === 'feed_skipped' && /automated sender|mailing list/.test(e.payload.note)) && all.some((e) => e.type === 'feed_started'); })()],
  ],
  nl_ok: (c) => [
    ['Brevo draft created with the API key', has(c, 'POST /brevo/v3/emailCampaigns')[0]?.brevo === 'BREVO_KEY'],
    ['Campaign: subject, sender, list, preheader', (() => { const b = has(c, 'POST /brevo/v3/emailCampaigns')[0]?.body;
      return b?.subject === 'Three AI habits for busy managers' && b.sender.email === 'hello@accelpro.academy' && b.recipients.listIds[0] === 2 && b.previewText === 'Save two hours a week'; })()],
    ['HTML: heading, bold, list, link, button, unsubscribe; no send', (() => { const h = has(c, 'POST /brevo/v3/emailCampaigns')[0]?.body?.htmlContent || '';
      return h.includes('<h3>This week</h3>') && h.includes('<strong>two hours</strong>') && h.includes('<li>Draft the agenda with AI</li>')
        && h.includes('<a href="https://accelpro.academy">our site</a>') && h.includes('accelpro.academy/fit') && h.includes('{{ unsubscribe }}')
        && c.every((x) => !x.key.includes('sendNow')); })()],
    ['finish_publish ok with the Brevo edit link', finish(c)?.p_ok === true && finish(c)?.p_url === 'https://app.brevo.com/marketing-campaign/edit/77'],
  ],
  nl_send: (c) => [
    ['Designed HTML used as it is', (has(c, 'POST /brevo/v3/emailCampaigns')[0]?.body?.htmlContent || '').includes('Designed issue')],
    ['Campaign sent to the list after approval', has(c, 'POST /brevo/v3/emailCampaigns/77/sendNow').length === 1],
    ['finish_publish ok with the Brevo report link', finish(c)?.p_ok === true && finish(c)?.p_url === 'https://app.brevo.com/marketing-campaign/report/77'],
  ],
  nl_no_settings: (c) => [
    ['No Brevo call', has(c, 'POST /brevo/v3/emailCampaigns').length === 0],
    ['finish_publish failed naming the missing settings', finish(c)?.p_ok === false && /sender_email/.test(finish(c)?.p_error || '') && /list_ids/.test(finish(c)?.p_error || '')],
  ],
  mail_ok: (c) => {
    const sent = (() => { try { return readFileSync('/tmp/smtp-sink.jsonl', 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } })();
    const m = sent[sent.length - 1] || {};
    return [
      ['One email sent from the AccelPro mailbox', sent.length === 1 && /info@accelpro\.academy/.test(m.from) && /AccelPro Academy/.test(m.from)],
      ['To the customer, BCC copy to the mailbox, Re: subject', m.to === 'priya.manager@example.com' && m.bcc?.includes('info@accelpro.academy') && m.subject === 'Re: Course fees'],
      ['HTML and text parts, no n8n attribution', /<strong>No coding background is needed\.<\/strong>/.test(m.html || '') && /No coding background/.test(m.text || '') && !/n8n/.test((m.html || '') + (m.text || ''))],
      ['finish_publish ok with the message id', finish(c)?.p_ok === true && /@/.test(finish(c)?.p_post_id || '')],
    ];
  },
  mail_no_to: (c) => [
    ['Nothing sent without a recipient', (() => { try { return readFileSync('/tmp/smtp-sink.jsonl', 'utf8').trim() === ''; } catch { return true; } })()],
    ['finish_publish failed naming to_email', finish(c)?.p_ok === false && /to_email/.test(finish(c)?.p_error || '')],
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
  if (process.env.E2E_DEBUG) console.log(JSON.stringify(calls.map((x) => [x.key, x.body])).slice(0, 3000));
  for (const [label, pass] of checks[s](calls)) {
    console.log(`${pass ? '  PASS' : '  FAIL'}  ${label}`);
    if (!pass) failed++;
  }
  if (checks[s](calls).some(([, p]) => !p)) console.log('  calls:', calls.map((x) => x.key).join(' | '), '\n  n8n output:', out.slice(-1500));
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
