// Support inbox · Brand · AccelPro — settings for the AccelPro inbox (its Gmail trigger sits just before this node).
// To add a brand: copy the trigger and this node, set the copy's Gmail credential and these values. Story: US-15.
const settings = {
  brand_id: 'accelpro',
  agent_id: 'AG-15',
  own_addresses: [],              // the inbox's own address(es); mail from these is ignored. Empty = trust "-from:me" in the trigger.
  runner_url: 'https://radiant-snapdragon-793869.hostingersite.com/webhook/ag-run',
};
return $input.all().map((i) => ({ json: { ...i.json, _brand: settings } }));
