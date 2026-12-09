// Email draft · No credential — this brand has no Gmail credential in the workflow yet. US-06.
const j = $input.first().json;
return [{ json: { ok: false, error: `No Gmail credential is set up for brand "${j.brand_id}". In n8n: copy "Create draft · AccelPro", `
  + `set its credential to "<Brand> · Gmail", rename it, and add a rule for "${j.brand_id}" in "Pick brand credential".` } }];
