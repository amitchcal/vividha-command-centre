// CEO bot · Run reply — tell the CEO the agent has started (or why it did not).
const p = $('Run request').first().json;
const res = $input.first().json;
const ok = res.statusCode >= 200 && res.statusCode < 300;
return [{ json: { chat_id: p.chat_id, text: ok
  ? `⏳ ${p.body.agent_id} started for ${p.body.brand_id}. Drafts will arrive here for approval.`
  : `⚠️ Could not start ${p.body.agent_id}: HTTP ${res.statusCode} ${JSON.stringify(res.body || '').slice(0, 200)}` } }];
