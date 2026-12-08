// AG-06 · No credential — this brand has no Meta credential in the workflow yet. US-06.
const pre = $input.first().json;
return [{
  json: {
    ok: false,
    error: `No Meta credential is set up for brand "${pre.brand_id}". In n8n: duplicate "Page token · AccelPro", `
      + `set its credential to "<Brand> · Meta", and add a rule for "${pre.brand_id}" in "Pick brand credential".`,
  },
}];
