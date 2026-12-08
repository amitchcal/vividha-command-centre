// Shared · Run summary — rows for agent_runs and events (Agent Console, US-05).
const cfg = $('Config').first().json;
const item = $('Check claim').first().json.item;
const res = $('Result').first().json;
const fin = $input.first().json;
const finishOk = fin.statusCode >= 200 && fin.statusCode < 300;
const error = res.error || (finishOk ? null
  : `Posted, but finish_publish failed (HTTP ${fin.statusCode}); the item is stuck in "publishing" — fix it by hand`);

return [{
  json: {
    run: {
      brand_id: cfg.brand_id,
      work_order_id: cfg.work_order_id,
      agent_id: cfg.agent_id,
      status: res.ok && finishOk ? 'success' : 'error',
      input: { content_item_id: item.id, channel: item.channel },
      output: { url: res.url, post_id: res.post_id },
      error,
      started_at: cfg.started_at,
      finished_at: new Date().toISOString(),
    },
    event: {
      brand_id: cfg.brand_id,
      source: cfg.agent_id,
      work_order_id: cfg.work_order_id,
      type: 'publish',
      status: res.ok && finishOk ? 'success' : 'error',
      payload: { content_item_id: item.id, channel: item.channel, url: res.url, error },
    },
  },
}];
