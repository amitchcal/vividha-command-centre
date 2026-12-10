// Runner · Build request — brand profile + agent prompt + shared output contract → one Claude API request.
// Brands differ only in data: this node is identical for every brand and agent. Stories: US-02, US-06.
const cfg = $('Config').first().json;
const res = $input.first().json;
const short = (b) => (typeof b === 'string' ? b : JSON.stringify(b || '')).slice(0, 300);

if (res.statusCode !== 200) return [{ json: { ok: false, error: `Could not load agent context: HTTP ${res.statusCode} ${short(res.body)}` } }];
const ctx = res.body;
if (!ctx || !ctx.brand) return [{ json: { ok: false, error: `Brand "${cfg.brand_id}" or agent "${cfg.agent_id}" not found` } }];
if (!ctx.agent.enabled) return [{ json: { ok: false, error: `${cfg.agent_id} ${ctx.agent.name} is switched off` } }];
if (!ctx.prompt) return [{ json: { ok: false, error: `No active prompt for ${cfg.agent_id}. Add one in agent_prompts.` } }];

const b = ctx.brand, p = ctx.profile, a = ctx.agent, pr = ctx.prompt;
const list = (x) => (Array.isArray(x) && x.length ? x.map((v) => `- ${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n') : '- (none given)');
// Delivery settings (e.g. extras.brevo sender and lists) are not writing rules: keep them out of the prompt.
const rules = Object.fromEntries(Object.entries(p.extras || {}).filter(([k]) => k !== 'brevo'));
const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

const brandBlock = [
  `# Brand: ${b.name}${b.domain ? ` (${b.domain})` : ''}`,
  `Tagline: ${p.tagline || '-'}`,
  `Audience: ${p.audience || '-'}`,
  `Voice: ${p.voice || '-'} Tone: ${p.tone}. Spelling: ${p.spelling || 'en-GB'}.${p.hinglish ? ' A light Hinglish touch is welcome where natural.' : ''}`,
  `Locale ${p.locale}, currency ${p.currency}, time zone ${p.timezone}. Today is ${today}.`,
  `## Content pillars\n${list(p.pillars)}`,
  `## Offers\n${list(p.offers)}`,
  `## Facts you may cite (never invent others)\n${list(p.proof)}`,
  `## Calls to action\n${list(p.ctas)}`,
  `## Never use these words\n${(p.banned_words || []).join(', ') || '(none)'}`,
  `## Posting limits per day\n${JSON.stringify(p.posting_limits || {})}`,
  `## Brand-specific rules\n${JSON.stringify(rules)}`,
  `## Visual theme\n${JSON.stringify(b.theme || {})}`,
].join('\n\n');

const contract = `# Output contract (strict)
Reply with ONE JSON object and nothing else: no prose before or after, no code fences.
Shape: {"summary":"one sentence for the CEO","items":[{"channel":"","type":"","title":"","body":"","hashtags":[],"pillar":"","scheduled_at":null,"slug":null,"meta":{}}]}
- channel: youtube | instagram | facebook | linkedin | linkedin_personal | email | web | internal
- type: post | carousel | reel | short | video | story | article | newsletter | reply | landing_page | outreach_email | video_plan | design_brief | calendar | report | brief | ad_plan
- body is required and must be final, publishable text in the brand voice. title may be null for social posts.
- Use only facts from the brand profile or the task input. If something is unknown, say so instead of inventing it.
${pr.output_rules}`;

const promptPayload = Object.fromEntries(Object.entries(cfg.payload || {}).filter(([k]) => k !== 'force_meta'));
const fill = (t) => t.replace(/\{\{task\}\}/g, cfg.task).replace(/\{\{payload\}\}/g, JSON.stringify(promptPayload));

return [{
  json: {
    ok: true,
    agent_name: a.name,
    brand_name: b.name,
    prompt_version: pr.version,
    prompt_id: pr.id,
    banned: (p.banned_words || []).map((w) => String(w).toLowerCase()),
    request: {
      model: pr.model || cfg.fallback_model,
      max_tokens: pr.max_tokens,
      // No temperature: current Claude models (5.x) reject it. agent_prompts.temperature is kept for older models only.
      ...(/^claude-(3|4)/.test(pr.model || '') && pr.temperature != null ? { temperature: Number(pr.temperature) } : {}),
      system: `${pr.system_prompt}\n\n${brandBlock}\n\n${contract}`,
      messages: [{ role: 'user', content: fill(pr.task_template) }],
    },
  },
}];
