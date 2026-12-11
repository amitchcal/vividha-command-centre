// Competitors · Build run — fetched pages → plain text excerpts → one AG-13 request per brand, with citations. US-19.
const cfgs = Object.fromEntries($('Config').all().map((i) => [i.json.brand_id, i.json]));
const toText = (html) => String(html || '')
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<svg[\s\S]*?<\/svg>/gi, ' ')
  .replace(/<\/(p|div|li|h[1-6]|section|br|tr)>/gi, '\n')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/&[a-z]+;/g, ' ')
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
const titleOf = (html) => ((String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim().slice(0, 150);

const byBrand = {};
$input.all().forEach((res, i) => {
  const src = $('Plan sources').itemMatching(i).json;
  const r = res.json;
  const html = typeof r.body === 'string' ? r.body : typeof r.data === 'string' ? r.data : null;   // text responses land in body or data
  const ok = r.statusCode >= 200 && r.statusCode < 300 && html !== null;
  const b = (byBrand[src.brand_id] ??= { sources: [], failed: [] });
  if (!ok) { b.failed.push(`${src.url} (HTTP ${r.statusCode || 'no answer'})`); return; }
  const c = cfgs[src.brand_id];
  const text = toText(html).slice(0, c ? c.max_chars : 3500);
  if (text.length < 200) { b.failed.push(`${src.url} (page had almost no readable text)`); return; }
  b.sources.push({ name: src.name, title: titleOf(html) || src.name, url: src.url, ...(src.tier ? { tier: src.tier } : {}), ...(src.note ? { note: src.note } : {}), text });
});

const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
return Object.entries(byBrand).map(([brand_id, b]) => {
  const c = cfgs[brand_id] || {};
  if (!b.sources.length) {
    return { json: { skip: true, brand_id, agent_id: c.agent_id || 'AG-13', note: `No competitor page could be read: ${b.failed.join('; ')}` } };
  }
  return { json: { skip: false, brand_id, agent_id: c.agent_id, url: c.runner_url, body: {
    brand_id, agent_id: c.agent_id,
    task: `Competitor brief for the week of ${today}, from ${b.sources.length} competitor pages.`,
    payload: { sources: b.sources, unreadable: b.failed },
  } } };
});
