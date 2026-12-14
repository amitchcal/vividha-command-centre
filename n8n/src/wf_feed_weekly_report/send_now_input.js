// Send now — the Command Centre's "Send now" button (UX for the live demo, US-27). Runs the job at once for one unit.
// Body: { brand_id }. The schedule keeps running as before; a Send now run is treated like "Run test" (no first-Wednesday rule).
const body = ($input.first() && $input.first().json.body) || {};
const brand_id = String(body.brand_id || '').trim();
return [{ json: brand_id ? { brand_id, send_now: true } : { send_now: true } }];
