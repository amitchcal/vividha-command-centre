// CEO bot · Draft request — approved email → its action workflow: newsletters to Brevo drafts, other emails sent from the brand mailbox.
const BASE = 'https://radiant-snapdragon-793869.hostingersite.com/webhook';
const d = $('Decided').first().json;
const path = d.item.type === 'newsletter' ? 'act-newsletter' : 'act-email-send';
return [{ json: { url: `${BASE}/${path}`, body: { brand_id: d.item.brand_id, content_item_id: d.item.id, agent_id: d.item.agent_id } } }];
