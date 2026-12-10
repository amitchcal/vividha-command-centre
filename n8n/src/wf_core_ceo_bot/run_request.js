// CEO bot · Run request — /run command → the Agent Runner's webhook body.
const RUNNER_URL = 'https://radiant-snapdragon-793869.hostingersite.com/webhook/ag-run';
const p = $input.first().json;
return [{ json: { url: RUNNER_URL, body: { brand_id: p.brand_id, agent_id: p.agent_id, task: p.task, payload: { source: 'telegram' } }, chat_id: p.chat_id } }];
