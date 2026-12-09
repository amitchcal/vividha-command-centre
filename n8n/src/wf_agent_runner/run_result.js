// Runner · Run result — every path (success or failure) ends here in one shape: rows for agent_runs, events, work_orders.
const cfg = $('Config').first().json;
const j = $input.first().json;
const parsed = $('Parse output').isExecuted ? $('Parse output').first().json : {};
const saved = $('Saved').isExecuted ? $('Saved').all().map((i) => i.json).filter((x) => x.id) : [];
const ok = j.ok === true && saved.length > 0;
const error = ok ? null : String(j.error || 'Unknown error').slice(0, 2000);
const ids = saved.map((s) => s.id);
const br = $('Build request').isExecuted ? $('Build request').first().json : {};

return [{
  json: {
    ok,
    error,
    work_order_id: cfg.work_order_id,
    work_order_patch: ok
      ? { status: 'done', result: { content_item_ids: ids, summary: parsed.summary || null }, error: null, finished_at: new Date().toISOString() }
      : { status: 'failed', error, finished_at: new Date().toISOString() },
    run: {
      brand_id: cfg.brand_id,
      work_order_id: cfg.work_order_id,
      agent_id: cfg.agent_id,
      prompt_version: br.prompt_version || null,
      status: ok ? 'success' : 'error',
      input: { task: cfg.task, payload: cfg.payload },
      output: { content_item_ids: ids, summary: parsed.summary || null, problems: parsed.problems || [], usage: parsed.usage || null, model: parsed.model || null },
      error,
      started_at: cfg.started_at,
      finished_at: new Date().toISOString(),
    },
    event: {
      brand_id: cfg.brand_id,
      source: cfg.agent_id || 'runner',
      work_order_id: cfg.work_order_id,
      type: 'result',
      status: ok ? 'success' : 'error',
      payload: { content_item_ids: ids, summary: parsed.summary || null, error },
    },
    log: cfg.ok === true,               // bad requests are not logged: their ids may not exist
    // Failure notice for the CEO (no buttons).
    notice: ok ? null : `❌ ${cfg.agent_id || 'Agent'} failed for ${cfg.brand_id || '?'}:\n${error}`,
    chat_id: cfg.ceo_chat_id,
  },
}];
