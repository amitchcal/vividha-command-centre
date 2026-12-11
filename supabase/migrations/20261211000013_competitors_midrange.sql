-- US-23: AccelPro competitor list reset to mid-range Indian AI-training players (CEO, 11 Dec 2026). Editable at /competitors.
update brand_profiles set competitors = '[
  {"name":"NovelVista","url":"https://www.novelvista.com/in/generative-ai-in-business","tier":"mid-range","note":"GenAI for Business; also GenAI for PM","active":true},
  {"name":"Outskill","url":"https://www.outskill.com","tier":"mid-range","note":"2-day Generative AI Mastermind","active":true},
  {"name":"Skill Nation","url":"https://skillnation.ai/workshops.html","tier":"mid-range","note":"Live AI workshops; Hardik Raja and Navin Parmar","active":true},
  {"name":"Hardik Raja (HR Academy)","url":"https://hardikraja.com/innercircle-program.html","tier":"mid-range","note":"Paid Inner Circle behind free workshops","active":true},
  {"name":"Freedom with AI","url":"https://freedomwithai.com/","tier":"mid-range","note":"Free 3-hour masterclass funnel","active":true},
  {"name":"Digital Scholar","url":"https://digitalscholar.in/","tier":"mid-range","note":"Digital marketing with AI; Agentic AI Mastery","active":true},
  {"name":"Cloud Train","url":"https://www.thecloudtrain.com/","tier":"watch","note":"IT and DevOps audience; DevOps with AI","active":true}
]'::jsonb, updated_at = now() where brand_id = 'accelpro';

-- 7 sources need more room than 12000 tokens.
update agent_prompts set max_tokens = 16000 where agent_id = 'AG-13' and brand_id is null and active;
