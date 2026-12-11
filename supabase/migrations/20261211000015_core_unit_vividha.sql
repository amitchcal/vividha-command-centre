-- 0.8.0 · US-24 (revised, CEO 11 Dec 2026): the core is its own unit, Vividha Enterprise. AccelPro becomes a child unit
-- with every module on. The core profile is a template copied from AccelPro's set-up and rewritten for Vividha.

insert into public.brands (id, name, domain, n8n_folder, status, theme, is_core, unit_label)
select 'vividha', 'Vividha Enterprise', 'vividhaenterprise.com', '00_Vividha', 'active',
       theme || '{"logo": null, "source": "Copied from AccelPro on 2026-12-11"}'::jsonb, true, 'Vividha Enterprise · Core (all modules)'
  from public.brands where id = 'accelpro'
on conflict (id) do update set is_core = true, unit_label = excluded.unit_label, status = 'active';

update public.brands set is_core = false, unit_label = 'AccelPro Academy · Training' where id = 'accelpro';

insert into public.brand_profiles (brand_id, tagline, audience, voice, tone, hinglish, locale, currency, timezone, spelling,
  pillars, banned_words, ctas, posting_limits, offers, proof, competitors, extras)
select 'vividha',
  'AI that runs the routine, so your team runs the business.',
  'Owners, CXOs and department heads of Indian SMEs and mid-size companies (and Indian-run businesses abroad) who want routine work in sales, marketing, support and operations automated with AI agents, under human approval.',
  'Clear, practical and businesslike. Lead with the business result, then show the workflow. Plain words, no hype, every term explained the first time.',
  tone, false, locale, currency, timezone, spelling,
  '["AI automation for business functions", "Human-in-the-loop approvals", "Case stories from our own units", "Practical AI for teams", "Data, risk and governance"]'::jsonb,
  banned_words,
  '[{"url": "https://vividhaenterprise.com", "label": "Book a free AI automation audit"}]'::jsonb,
  posting_limits,
  '[{"id": "ai-audit", "name": "Free AI automation audit", "format": "45-minute call plus a short written report",
     "promise": "Find the three routine processes AI can take over first, with effort and payback.",
     "who_for": ["SME owners", "CXOs", "Department heads"],
     "outcomes": ["A ranked list of automation opportunities", "A rough effort and cost estimate", "A pilot plan for one department"],
     "price_note": "Free", "cta": {"url": "https://vividhaenterprise.com", "label": "Book a free AI automation audit"}},
    {"id": "command-centre", "name": "AI Command Centre for your company", "format": "Configured per department, approval-first",
     "promise": "One place where AI agents draft the work and your heads approve it.",
     "who_for": ["Companies with separate departments and department heads"],
     "outcomes": ["Agents for marketing, sales and support", "One approval inbox", "Weekly numbers without manual reports"],
     "price_note": "Shared on enquiry"}]'::jsonb,
  '["Runs its own business units on the same platform: AccelPro Academy, AccelSmith and Affiqube", "Founder has 25 years in IT, including about 15 years in project and product management across banking, payments, fintech and engineering", "Based in Kolkata"]'::jsonb,
  competitors,
  jsonb_build_object('site', 'https://vividhaenterprise.com', 'contact_email', 'info@vividhaenterprise.com',
    'compliance', extras->>'compliance',
    'brevo', jsonb_build_object('sender_name', 'Vividha Enterprise', 'sender_email', 'info@vividhaenterprise.com', 'reply_to', 'info@vividhaenterprise.com', 'list_ids', '[]'::jsonb),
    'note', 'Core template. Competitor list copied from AccelPro; edit on the Competitors page.')
  from public.brand_profiles where brand_id = 'accelpro'
on conflict (brand_id) do nothing;

-- Channels: same shape as AccelPro; social logins are not connected for the core, email drafts go through Brevo.
insert into public.channels (brand_id, platform, account_ref, credential_name, status, quota_note, daily_limit, auto_publish)
select 'vividha', platform,
       null,
       case platform when 'email' then 'Core · Brevo' when 'telegram' then 'Core · Telegram CEO bot' else replace(credential_name, 'AccelPro', 'Vividha') end,
       case when platform in ('email') then 'pending_approval' else 'not_connected' end,
       case when platform = 'email' then 'Brevo drafts only; sender info@vividhaenterprise.com; needs a Brevo list' else 'Core template channel' end,
       daily_limit, false
  from public.channels where brand_id = 'accelpro'
on conflict (brand_id, platform) do nothing;

-- Two sample posts so the core's screens are not empty (template content; never auto-published: channel auto_publish is off).
insert into public.content_items (brand_id, channel, type, title, body, pillar, hashtags, status, agent_id, scheduled_at)
select 'vividha', 'linkedin', 'post', t, b, p, h, s, 'AG-02', case when s = 'scheduled' then now() + interval '3 days' end
  from (values
    ('Your heads approve. AI does the routine.', 'Most teams do not need more software. They need fewer routine tasks. (sample text; see the live row)', 'Human-in-the-loop approvals', '{AIAutomation,SME,Operations}'::text[], 'draft'),
    ('Three processes to automate first', 'Where should a mid-size company start with AI agents? (sample text; see the live row)', 'AI automation for business functions', '{AIAgents,BusinessAutomation}'::text[], 'scheduled')
  ) v(t, b, p, h, s)
 where not exists (select 1 from public.content_items where brand_id = 'vividha');
