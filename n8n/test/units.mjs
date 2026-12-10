// Unit tests for Code-node logic that the CLI e2e cannot reach (Telegram trigger, Gmail).
// Usage: node n8n/test/units.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
// Runs one Code-node file with a fake $input and $('Node') lookup.
function run(wf, file, input, nodes = {}) {
  const src = readFileSync(join(here, '..', 'src', wf, `${file}.js`), 'utf8');
  const $input = { first: () => ({ json: input }), all: () => [{ json: input }] };
  const $ = (n) => ({ first: () => ({ json: nodes[n] }), all: () => [{ json: nodes[n] }], isExecuted: n in nodes });
  return new Function('$input', '$', src)($input, $);
}
const ID = '22222222-2222-4222-8222-222222222220';
let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`  PASS  ${name}`); };

t('CEO bot: approve button from the CEO chat', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'parse_update', { callback_query: { id: 'cb1', data: `a:${ID}`, message: { chat: { id: 8697543681 }, message_id: 7, text: 'card' } } });
  assert.equal(json.action, 'decide'); assert.equal(json.decision, 'approved'); assert.equal(json.content_item_id, ID); assert.equal(json.message_id, 7);
});
t('CEO bot: reject button', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'parse_update', { callback_query: { id: 'cb1', data: `r:${ID}`, message: { chat: { id: 8697543681 }, message_id: 7 } } });
  assert.equal(json.decision, 'rejected');
});
t('CEO bot: other chats ignored', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'parse_update', { message: { chat: { id: 123 }, text: '/run accelpro AG-02 hi there' } });
  assert.equal(json.action, 'ignore');
});
t('CEO bot: /run parsed', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'parse_update', { message: { chat: { id: 8697543681 }, text: '/run AccelPro ag-12 Landing page for the exec course' } });
  assert.deepEqual([json.action, json.brand_id, json.agent_id, json.task], ['run', 'accelpro', 'AG-12', 'Landing page for the exec course']);
});
t('CEO bot: unknown brand answered, not run', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'parse_update', { message: { chat: { id: 8697543681 }, text: '/run acme AG-02 posts' } });
  assert.equal(json.action, 'reply'); assert.match(json.text, /Unknown brand/);
});
t('CEO bot: anything else gets help', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'parse_update', { message: { chat: { id: 8697543681 }, text: 'hello' } });
  assert.equal(json.action, 'reply'); assert.match(json.text, /\/run <brand> <agent> <task>/);
});
const parsed = { callback_id: 'cb1', chat_id: '8697543681', message_id: 7, original_text: 'AccelPro · Writer\nPost' };
t('CEO bot: approved outreach email asks for a Gmail draft', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'decided', { statusCode: 200, body: { id: ID, status: 'scheduled', channel: 'email', type: 'outreach_email', brand_id: 'accelpro' } }, { 'Parse update': parsed });
  assert.equal(json.ok, true); assert.equal(json.needs_draft, true); assert.match(json.text, /Approved .*ready to publish/);
});
t('CEO bot: approved landing page is live, no draft', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'decided', { statusCode: 200, body: { id: ID, status: 'published', channel: 'web', type: 'landing_page' } }, { 'Parse update': parsed });
  assert.equal(json.needs_draft, false); assert.match(json.text, /live/);
});
t('CEO bot: second tap on a decided item explains why nothing changed', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'decided', { statusCode: 400, body: { message: `Item ${ID} is not waiting for a decision` } }, { 'Parse update': parsed });
  assert.equal(json.ok, false); assert.match(json.text, /Not changed: Item .* not waiting/);
});
t('Email send: preflight needs a recipient', () => {
  const [{ json }] = run('wf_act_email_send', 'preflight', {}, { 'Check claim': { item: { channel: 'email', type: 'reply', meta: {}, title: 'Re: x', body: 'b', brand_id: 'accelpro' } } });
  assert.equal(json.ok, false); assert.match(json.error, /to_email/);
});
t('Email send: preflight passes a good item', () => {
  const [{ json }] = run('wf_act_email_send', 'preflight', {}, { 'Check claim': { item: { channel: 'email', type: 'outreach_email', meta: { to_email: 'a@b.co' }, title: 'Hi', body: 'b', brand_id: 'accelpro' } } });
  assert.equal(json.ok, true); assert.equal(json.to, 'a@b.co');
});
t('Email send: mail server error surfaced', () => {
  const [{ json }] = run('wf_act_email_send', 'send_result', { error: { message: 'Invalid login: 535 Authentication failed' } });
  assert.equal(json.ok, false); assert.match(json.error, /Mail server: Invalid login/);
});
t('Email send: accepted message gives its id', () => {
  const [{ json }] = run('wf_act_email_send', 'send_result', { messageId: '<abc@accelpro.academy>', accepted: ['a@b.co'], rejected: [] });
  assert.equal(json.ok, true); assert.equal(json.post_id, '<abc@accelpro.academy>');
});
t('CEO bot: approved newsletter goes to Brevo, reply to the mailbox', () => {
  const dec = (type) => run('wf_core_ceo_bot', 'decided', { statusCode: 200, body: { id: ID, status: 'scheduled', channel: 'email', type, brand_id: 'accelpro' } },
    { 'Parse update': { callback_id: 'c', chat_id: 1, message_id: 2, original_text: 'card' } })[0].json;
  assert.equal(dec('newsletter').needs_draft, true);
  const url = (type) => run('wf_core_ceo_bot', 'draft_request', {}, { Decided: { item: { id: ID, brand_id: 'accelpro', type, agent_id: 'AG-08' } } })[0].json.url;
  assert.match(url('newsletter'), /\/webhook\/act-newsletter$/); assert.match(url('reply'), /\/webhook\/act-email-send$/);
});
t('CEO bot: accelsmith alias runs the consulting brand', () => {
  const [{ json }] = run('wf_core_ceo_bot', 'parse_update', { message: { chat: { id: 8697543681 }, text: '/run AccelSmith AG-02 one post on process automation' } });
  assert.equal(json.action, 'run'); assert.equal(json.brand_id, 'consulting');
});
t('Email send: brand mailbox, BCC copy, Re: subject, HTML', () => {
  const [{ json }] = run('wf_act_email_send', 'preflight', {}, { 'Check claim': { item: { channel: 'email', type: 'reply',
    meta: { to_email: 'a@b.co', original_subject: 'Course fees' }, title: 'Your question', body: 'Hi **Priya**,\n\n- one\n- two', brand_id: 'consulting' } } });
  assert.equal(json.ok, true); assert.equal(json.from, '"AccelSmith" <info@accelsmith.com>'); assert.equal(json.bcc, 'info@accelsmith.com');
  assert.equal(json.subject, 'Re: Course fees'); assert.match(json.html, /<strong>Priya<\/strong>/); assert.match(json.html, /<li>one<\/li>/);
});
console.log(`\n${n} unit checks passed`);
