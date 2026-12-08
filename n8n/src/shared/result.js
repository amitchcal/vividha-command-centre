// Shared · Result — every path (success or failure) ends here in one shape.
const j = $input.first().json;
const ok = j.ok === true;
return [{
  json: {
    ok,
    url: ok ? j.url || null : null,
    post_id: ok ? j.post_id || null : null,
    error: ok ? null : String(j.error || 'Unknown error').slice(0, 2000),
  },
}];
