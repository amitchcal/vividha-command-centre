// Support inbox · Brand · Vividha — settings for the Vividha Enterprise (core unit) inbox (its IMAP trigger sits just before this node).
// To add a brand: copy the trigger and this node, set the copy's "<Brand> · Inbox" credential and these values. Story: US-15.
const settings = {
  brand_id: 'vividha',
  agent_id: 'AG-15',
  own_addresses: ['info@vividhaenterprise.com'],   // mail from the inbox itself (including our BCC copies) is ignored
  runner_url: 'https://radiant-snapdragon-793869.hostingersite.com/webhook/ag-run',
};
return $input.all().map((i) => ({ json: { ...i.json, _brand: settings } }));
