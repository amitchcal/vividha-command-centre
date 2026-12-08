// Shared · Check claim — did claim_for_publish lock the item for us? (no double posts, brand check). US-04.
const cfg = $('Config').first().json;
const res = $input.first().json;
const short = (b) => (typeof b === 'string' ? b : JSON.stringify(b || '')).slice(0, 300);

if (!cfg.ok) return [{ json: { claimed: false, reason: `Bad request: ${cfg.error}` } }];
if (res.statusCode !== 200) {
  return [{ json: { claimed: false, reason: `Claim failed: HTTP ${res.statusCode} ${short(res.body)}` } }];
}
const rows = Array.isArray(res.body) ? res.body : [];
if (!rows.length) {
  return [{ json: { claimed: false, reason: 'Not claimable: item is not scheduled/failed, is already published, or belongs to another brand' } }];
}
return [{ json: { claimed: true, item: rows[0] } }];
