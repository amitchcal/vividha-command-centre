// Shared · Feed result — what each feeder asked the Agent Runner to do, as events rows (Agent Console, US-05).
// Input: the "Start agent" responses, one per job; each is matched back to its request from "Build run".
const events = $input.all().map((res, i) => {
  const p = $('Build run').itemMatching(i).json;
  const a = res.json;
  const ok = a.statusCode >= 200 && a.statusCode < 300;
  return {
    brand_id: p.brand_id, source: p.agent_id, type: 'feed_started', status: ok ? 'success' : 'error',
    payload: { feeder: $workflow.name, task: String(p.body.task).slice(0, 300),
      note: ok ? 'Agent Runner accepted the job' : `Agent Runner answered HTTP ${a.statusCode}` },
  };
});
return [{ json: { events, started: events.filter((e) => e.status === 'success').length, failed: events.filter((e) => e.status !== 'success').length } }];
