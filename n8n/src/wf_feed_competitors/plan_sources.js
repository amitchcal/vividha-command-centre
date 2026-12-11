// Competitors · Plan sources — one item per competitor page to fetch; brands without competitors are reported, not run.
const cfgs = $('Config').all().map((i) => i.json);
const out = [];
$input.all().forEach((res, i) => {
  const c = cfgs[i] || cfgs[0];
  const row = res.json.statusCode === 200 && Array.isArray(res.json.body) ? res.json.body[0] : null;
  const list = row && Array.isArray(row.competitors) ? row.competitors : [];
  const sources = list
    .filter((x) => !(x && typeof x === 'object' && x.active === false))
    .map((x) => (typeof x === 'string' ? { name: x, url: x } : { name: x && (x.name || x.url), url: x && x.url, tier: x && x.tier, note: x && x.note }))
    .filter((x) => x.url && /^https?:\/\/[^\s]+$/i.test(x.url))
    .slice(0, c.max_sources);
  if (!sources.length) {
    out.push({ json: { fetch: false, brand_id: c.brand_id, agent_id: c.agent_id,
      note: row ? 'No tracked competitors for this brand. Add them on the Competitors page of the Command Centre.' : `Could not read the brand profile (HTTP ${res.json.statusCode})` } });
    return;
  }
  sources.forEach((s) => out.push({ json: { fetch: true, brand_id: c.brand_id, agent_id: c.agent_id, name: String(s.name).slice(0, 80), url: s.url, tier: s.tier || null, note: s.note || null } }));
});
return out;
