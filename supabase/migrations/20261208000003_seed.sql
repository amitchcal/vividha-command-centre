-- Seed data: brands, AccelPro profile, channels and the 11 agents (section 5 of the build prompt).
-- Affiqube and Consulting stay 'inactive' until Phase 5 (switch-on by configuration only).

insert into public.brands (id, name, domain, n8n_folder, status, theme) values
('accelpro', 'AccelPro Academy', 'accelpro.academy', '10_AccelPro', 'active',
 '{"ink":"#090b0b","ink2":"#121515","gold":"#d4aa22","gold2":"#f0cc58","ivory":"#f7f2e9","muted":"#aaa69e",
   "sans":"Instrument Sans","serif":"Instrument Serif","mono":"Geist Mono","logo":"/brands/accelpro/logo-mark.svg",
   "source":"Read from accelpro.academy :root CSS on 2026-12-08"}'),
('affiqube', 'Affiqube', 'affiqube.com', '20_Affiqube', 'inactive',
 '{"ink":"#090b0b","ink2":"#121515","gold":"#d4aa22","gold2":"#f0cc58","ivory":"#f7f2e9","muted":"#aaa69e",
   "sans":"Instrument Sans","serif":"Instrument Serif","mono":"Geist Mono","logo":"/brands/affiqube/logo-mark.svg"}'),
('consulting', 'Vividha Consulting', null, '30_Consulting', 'inactive', '{}');

insert into public.brand_profiles (brand_id, tagline, audience, voice, tone, hinglish, pillars, banned_words, ctas, posting_limits) values
('accelpro', 'Practical AI for working professionals',
 'Indian working professionals and project managers learning practical AI for their daily work',
 'Clear, practical, mentor-like. Shows the workflow, not the hype. Indian English, short sentences.',
 'professional', false,
 '["AI for daily work","AI for project managers","Tool walkthroughs","Career and upskilling","Student wins"]',
 '{"revolutionary","game-changer","unleash","guaranteed income","get rich"}',
 '[{"label":"Join the free masterclass","url":"https://accelpro.academy"}]',
 '{"youtube":1,"instagram":2,"facebook":2,"linkedin":1,"email":1}'),
('affiqube', null, null, null, 'professional', false, '[]', '{}', '[]', '{}'),
('consulting', null, null, null, 'professional', false, '[]', '{}', '[]', '{}');

insert into public.channels (brand_id, platform, credential_name, status, quota_note, daily_limit) values
('accelpro','youtube',  'AccelPro · YouTube',  'pending_approval', 'Unaudited project: private uploads only, small daily cap until the API audit passes', 1),
('accelpro','instagram','AccelPro · Meta',     'pending_approval', '50 API posts per account per 24 h', 2),
('accelpro','facebook', 'AccelPro · Meta',     'pending_approval', 'Page posts via the same Meta app', 2),
('accelpro','linkedin', 'AccelPro · LinkedIn', 'pending_approval', 'Company page needs Community Management API approval', 1),
('accelpro','linkedin_personal','AccelPro · LinkedIn (personal)', 'not_connected', 'Fallback while company page access is pending', 1),
('accelpro','email',    'AccelPro · Brevo',    'not_connected', 'Brevo free tier daily send cap; SPF/DKIM/DMARC on accelpro.academy', 1),
('accelpro','telegram', 'Core · Telegram CEO bot', 'not_connected', 'Locked to the CEO chat id', null);

insert into public.agents (id, name, does, workflow, webhook_path) values
('AG-01','Strategist',        'Monthly theme, content pillars and calendar from brand profile and goals', 'wf_strategy_calendar','ag-01'),
('AG-02','Content Writer',    'Posts per channel in brand voice: hooks, CTAs, hashtags',                  'wf_content_write',    'ag-02'),
('AG-03','Video Producer',    'Faceless video plans and Google Flow prompt packs; stitches clips',        'wf_video_plan',       'ag-03'),
('AG-04','Designer',          'Carousel and thumbnail briefs plus image prompts',                         'wf_design_brief',     'ag-04'),
('AG-05','YouTube Publisher', 'Upload, title, description, tags, AI label, playlist',                     'wf_pub_youtube',      'ag-05'),
('AG-06','Meta Publisher',    'Instagram reels and carousels, Facebook Page posts, AI label',             'wf_pub_meta',         'ag-06'),
('AG-07','LinkedIn Publisher','Company page posts, personal profile fallback',                            'wf_pub_linkedin',     'ag-07'),
('AG-08','Email Marketer',    'Newsletter and nurture sequences via Brevo; lead magnets',                 'wf_email',            'ag-08'),
('AG-09','Lead Manager',      'Captures leads from forms and DMs, scores them, routes them to email',     'wf_leads',            'ag-09'),
('AG-10','Community Agent',   'Drafts replies to comments and DMs for approval',                          'wf_engage',           'ag-10'),
('AG-11','Analyst',           'Daily reach, engagement and leads per channel; weekly CEO report',         'wf_analytics',        'ag-11');
