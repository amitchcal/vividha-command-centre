// CEO bot · Draft request — approved email → its action workflow: newsletters to Brevo, other emails to Gmail.
const BASE = 'https://radiant-snapdragon-793869.hostingersite.com/webhook';
const d = $('Decided').first().json;
const path = d.item.type === 'newsletter' ? 'act-newsletter' : 'act-email-draft';
return [{ json: { url: `${BASE}/${path}`, body: { brand_id: d.item.brand_id, content_item_id: d.item.id, agent_id: d.item.agent_id } } }];
