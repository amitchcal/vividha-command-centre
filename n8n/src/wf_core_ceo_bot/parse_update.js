// CEO bot · Parse update — button taps (approve/reject) and text commands, locked to the CEO chat. Stories: US-03.
// Commands:  /run <brand> <AG-xx> <task>   start an agent    ·   /help
const CEO_CHAT_ID = '8697543681';
// Brand codes as stored in the database, with the names the CEO may type. AccelSmith's code is still "consulting".
const BRANDS = { vividha: 'Vividha Enterprise (core)', accelpro: 'AccelPro Academy', consulting: 'AccelSmith', affiqube: 'Affiqube' };
const ALIAS = { accelsmith: 'consulting', smith: 'consulting', academy: 'accelpro', core: 'vividha', vividhaenterprise: 'vividha' };
const brandList = 'core (Vividha Enterprise), accelpro (AccelPro Academy), accelsmith (AccelSmith), affiqube (Affiqube)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const u = $input.first().json;

const cb = u.callback_query;
const msg = u.message;
const chat = String((cb && cb.message && cb.message.chat.id) || (msg && msg.chat.id) || '');
if (chat !== CEO_CHAT_ID) return [{ json: { action: 'ignore', reason: `chat ${chat} is not the CEO chat` } }];

if (cb) {
  const m = String(cb.data || '').match(/^([ar]):(.+)$/);
  if (!m || !UUID.test(m[2])) return [{ json: { action: 'ignore', reason: 'unknown button' } }];
  return [{
    json: {
      action: 'decide',
      decision: m[1] === 'a' ? 'approved' : 'rejected',
      content_item_id: m[2],
      callback_id: cb.id,
      chat_id: chat,
      message_id: cb.message.message_id,
      original_text: cb.message.text || '',
    },
  }];
}

const text = String((msg && msg.text) || '').trim();
const run = text.match(/^\/run\s+(\S+)\s+(AG-\d{2})\s+([\s\S]{3,})$/i);
if (run) {
  const typed = run[1].toLowerCase();
  const brand = ALIAS[typed] || typed;
  if (!BRANDS[brand]) return [{ json: { action: 'reply', chat_id: chat, text: `Unknown brand "${typed}". Use: ${brandList}` } }];
  return [{ json: { action: 'run', chat_id: chat, brand_id: brand, agent_id: run[2].toUpperCase(), task: run[3].trim() } }];
}
return [{
  json: {
    action: 'reply',
    chat_id: chat,
    text: 'Commands:\n/run <brand> <agent> <task>\nExample: /run accelpro AG-02 three LinkedIn posts on AI for meeting notes\n\n'
      + `Brands: ${brandList}\n\nAgents: AG-01 Strategist, AG-02 Writer, AG-03 Video, AG-04 Designer, AG-08 Email, AG-09 Leads, AG-10 Community, `
      + 'AG-11 Analyst, AG-12 Landing page, AG-13 Competitor brief, AG-14 Outreach, AG-15 Support, AG-16 Ads plan\n\nApprove or reject drafts with the buttons under each card.',
  },
}];
