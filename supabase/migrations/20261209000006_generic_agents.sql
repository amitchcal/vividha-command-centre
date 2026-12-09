-- Generic agent layer (0.5.0). One Agent Runner serves every writing agent; brands differ only in data.
-- Stories: US-01, US-02, US-03, US-06, US-08, US-09, US-12 to US-16.

-- ---------- Brand profile: business-specific parts ----------
alter table public.brand_profiles
  add column if not exists offers       jsonb not null default '[]'::jsonb,   -- products/courses with promise, format, price note
  add column if not exists proof        jsonb not null default '[]'::jsonb,   -- facts the agents may cite (no invented numbers)
  add column if not exists competitors  jsonb not null default '[]'::jsonb,   -- names + URLs for AG-13
  add column if not exists extras       jsonb not null default '{}'::jsonb,   -- anything brand-specific (affiliate disclosure, compliance notes)
  add column if not exists spelling     text  not null default 'en-GB';

-- ---------- Agent catalogue ----------
alter table public.agents
  add column if not exists kind text not null default 'writer'
    check (kind in ('writer','publisher','analyst','router')),
  add column if not exists output text not null default 'content'
    check (output in ('content','report','lead_score','none'));

-- ---------- Prompts: one default per agent, optional override per brand ----------
create table if not exists public.agent_prompts (
  id             uuid primary key default gen_random_uuid(),
  agent_id       text not null references public.agents(id),
  brand_id       text references public.brands(id),          -- null = default for every brand
  version        text not null default 'v1',
  system_prompt  text not null,
  task_template  text not null default '{{task}}',           -- {{task}} and {{payload}} are filled by the Runner
  output_rules   text not null default '',                   -- extra rules appended to the shared output contract
  model          text not null default 'claude-sonnet-5-5',
  max_tokens     int  not null default 4000 check (max_tokens between 256 and 16000),
  temperature    numeric(3,2) not null default 0.6 check (temperature between 0 and 1),
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);
create unique index if not exists agent_prompts_one_active
  on public.agent_prompts (agent_id, coalesce(brand_id, '*')) where active;
alter table public.agent_prompts enable row level security;
create policy agent_prompts_select on public.agent_prompts for select to authenticated
  using (brand_id is null or (select private.has_brand_access(brand_id)));

-- ---------- Content: new channels and types used by the new agents ----------
alter table public.content_items drop constraint if exists content_items_channel_check;
alter table public.content_items add constraint content_items_channel_check
  check (channel in ('youtube','instagram','facebook','linkedin','linkedin_personal','email','web','internal'));
alter table public.content_items drop constraint if exists content_items_type_check;
alter table public.content_items add constraint content_items_type_check
  check (type in ('post','carousel','reel','short','video','story','article','newsletter','reply',
                  'landing_page','outreach_email','video_plan','design_brief','calendar','report','brief','ad_plan'));
alter table public.content_items
  add column if not exists agent_id text references public.agents(id),
  add column if not exists meta     jsonb not null default '{}'::jsonb,   -- agent-specific fields (shots, sections, recipient …)
  add column if not exists slug     text;                                  -- landing pages: /p/<brand>/<slug>
create unique index if not exists content_items_brand_slug on public.content_items (brand_id, slug) where slug is not null;

alter table public.channels drop constraint if exists channels_platform_check;
alter table public.channels add constraint channels_platform_check
  check (platform in ('youtube','instagram','facebook','linkedin','linkedin_personal','email','telegram','web','gmail'));

-- ---------- Runner context: brand + profile + the prompt to use, in one call ----------
create or replace function public.get_agent_context(p_brand text, p_agent text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'brand',   to_jsonb(b),
    'profile', to_jsonb(p),
    'agent',   to_jsonb(a),
    'prompt',  (select to_jsonb(ap) from public.agent_prompts ap
                 where ap.agent_id = p_agent and ap.active
                   and (ap.brand_id = p_brand or ap.brand_id is null)
                 order by ap.brand_id nulls last limit 1)
  )
  from public.brands b
  join public.brand_profiles p on p.brand_id = b.id
  join public.agents a on a.id = p_agent
  where b.id = p_brand;
$$;

-- ---------- Approval from Telegram or the web, in one transaction ----------
-- Approve → 'scheduled' (ready to publish); internal briefs and web landing pages go live at once ('published').
create or replace function public.decide_item(p_item uuid, p_decision text, p_via text, p_reason text default null)
returns public.content_items
language plpgsql security definer set search_path = '' as $$
declare v public.content_items;
begin
  if p_decision not in ('approved','rejected') then raise exception 'Bad decision %', p_decision; end if;
  if p_via not in ('web','telegram','auto') then raise exception 'Bad channel %', p_via; end if;

  update public.content_items
     set status = case
                    when p_decision = 'rejected' then 'rejected'
                    when channel in ('internal','web') then 'published'
                    else 'scheduled' end,
         published_at = case when p_decision = 'approved' and channel in ('internal','web') then now() else published_at end,
         updated_at = now()
   where id = p_item and status in ('idea','draft','needs_approval','approved')
  returning * into v;

  if v.id is null then raise exception 'Item % is not waiting for a decision', p_item; end if;

  insert into public.approvals (brand_id, content_item_id, decision, reason, decided_via)
  values (v.brand_id, v.id, p_decision, p_reason, p_via);
  insert into public.audit_log (brand_id, actor, action, entity, entity_id, details)
  values (v.brand_id, 'ceo:' || p_via, case when p_decision = 'approved' then 'approve' else 'reject' end,
          'content_item', v.id::text, jsonb_build_object('reason', p_reason, 'channel', v.channel, 'type', v.type));
  return v;
end $$;

revoke all on function public.get_agent_context(text, text) from public, anon, authenticated;
revoke all on function public.decide_item(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.get_agent_context(text, text) to service_role;
grant execute on function public.decide_item(uuid, text, text, text) to service_role;
