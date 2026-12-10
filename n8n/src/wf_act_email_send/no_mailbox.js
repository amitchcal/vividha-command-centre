// Email send · No mailbox — the brand has no "Send · …" node yet. US-06.
const j = $input.first().json;
return [{ json: { ok: false, error: `No mailbox is set up for brand "${j.brand_id}". In n8n: copy "Send · AccelPro", set its credential to "<Brand> · Send", `
  + `rename it, add a rule for "${j.brand_id}" in "Pick brand mailbox", and add the address in Preflight.` } }];
