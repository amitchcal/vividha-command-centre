// Weekly report · Build run — numbers from get_weekly_metrics → one AG-11 request per brand. Story: US-18.
const cfgs = $('Config').all().map((i) => i.json);
const fmt = (d) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });

return $input.all().map((res, i) => {
  const c = cfgs[i] || cfgs[0];
  const r = res.json;
  if (r.statusCode !== 200 || !r.body || !r.body.periods) {
    const why = r.body && (r.body.message || r.body.hint) ? (r.body.message || r.body.hint) : `HTTP ${r.statusCode}`;
    return { json: { skip: true, brand_id: c.brand_id, agent_id: c.agent_id, note: `Could not read metrics: ${why}` } };
  }
  const cur = r.body.periods.current || {};
  return {
    json: {
      skip: false,
      brand_id: c.brand_id,
      agent_id: c.agent_id,
      url: c.runner_url,
      body: {
        brand_id: c.brand_id,
        agent_id: c.agent_id,
        task: `Weekly marketing report, ${fmt(cur.from)} to ${fmt(cur.to)}. Compare with the previous ${c.days} days.`,
        payload: r.body,
      },
    },
  };
});
