// AG-05 · No credential — this brand has no YouTube credential in the workflow yet. US-06.
const j = $input.first().json;
return [{
  json: {
    ok: false,
    error: `No YouTube credential is set up for brand "${j.brand_id}". In n8n: copy the "· AccelPro" node group, `
      + `set the credential on its three HTTP nodes to "<Brand> · YouTube", rename them, and add a rule for "${j.brand_id}" in "Pick brand credential".`,
  },
}];
