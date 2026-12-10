// CEO bot · Draft request — approved email → the email-draft action workflow.
const ACTION_URL = 'https://radiant-snapdragon-793869.hostingersite.com/webhook/act-email-draft';
const d = $('Decided').first().json;
return [{ json: { url: ACTION_URL, body: { brand_id: d.item.brand_id, content_item_id: d.item.id, agent_id: d.item.agent_id } } }];
