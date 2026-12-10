// Shared · Feed skipped — jobs a feeder could not start (no data, no sources), as events rows. US-05.
const events = $input.all().map((i) => ({
  brand_id: i.json.brand_id, source: i.json.agent_id, type: 'feed_skipped', status: 'skipped',
  payload: { feeder: $workflow.name, note: i.json.note },
}));
return [{ json: { events } }];
