// CEO bot · Draft request — approved email → the email-draft action workflow.
const ACTION_URL = 'https://PASTE-N8N-DOMAIN/webhook/act-email-draft';
const d = $('Decided').first().json;
return [{ json: { url: ACTION_URL, body: { brand_id: d.item.brand_id, content_item_id: d.item.id, agent_id: d.item.agent_id } } }];
