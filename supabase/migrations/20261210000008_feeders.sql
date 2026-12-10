-- 0.6.0 Feeders: data the scheduled workflows hand to the agents.
-- get_weekly_metrics feeds AG-11 (weekly analyst report). Stories: US-18. Service role only.

create or replace function public.get_weekly_metrics(p_brand text, p_days int default 7)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with b as (
    select now() - make_interval(days => p_days) as cur_from,
           now() - make_interval(days => p_days * 2) as prev_from
  ),
  period as (
    select 'current' as period, cur_from as f, now() as t from b
    union all
    select 'previous', prev_from, cur_from from b
  )
  select jsonb_build_object(
    'brand_id', p_brand,
    'days', p_days,
    'generated_at', now(),
    'periods', (
      select jsonb_object_agg(p.period, jsonb_build_object(
        'from', p.f, 'to', p.t,
        'content_created', (select count(*) from content_items c where c.brand_id = p_brand and c.created_at >= p.f and c.created_at < p.t),
        'content_published', (select count(*) from content_items c where c.brand_id = p_brand and c.published_at >= p.f and c.published_at < p.t),
        'published_by_channel', coalesce((select jsonb_object_agg(channel, n) from (
            select channel, count(*) n from content_items c
            where c.brand_id = p_brand and c.published_at >= p.f and c.published_at < p.t group by channel) x), '{}'::jsonb),
        'created_by_agent', coalesce((select jsonb_object_agg(coalesce(agent_id, 'manual'), n) from (
            select agent_id, count(*) n from content_items c
            where c.brand_id = p_brand and c.created_at >= p.f and c.created_at < p.t group by agent_id) x), '{}'::jsonb),
        'publish_failures', (select count(*) from content_items c where c.brand_id = p_brand and c.status = 'failed' and c.updated_at >= p.f and c.updated_at < p.t),
        'approved', (select count(*) from approvals a where a.brand_id = p_brand and a.decision = 'approved' and a.decided_at >= p.f and a.decided_at < p.t),
        'rejected', (select count(*) from approvals a where a.brand_id = p_brand and a.decision = 'rejected' and a.decided_at >= p.f and a.decided_at < p.t),
        'agent_runs', (select count(*) from agent_runs r where r.brand_id = p_brand and r.started_at >= p.f and r.started_at < p.t),
        'agent_run_errors', (select count(*) from agent_runs r where r.brand_id = p_brand and r.status = 'error' and r.started_at >= p.f and r.started_at < p.t),
        'new_leads', (select count(*) from leads l where l.brand_id = p_brand and l.created_at >= p.f and l.created_at < p.t),
        'leads_by_stage', coalesce((select jsonb_object_agg(stage, n) from (
            select stage, count(*) n from leads l
            where l.brand_id = p_brand and l.created_at >= p.f and l.created_at < p.t group by stage) x), '{}'::jsonb)
      ))
      from period p
    ),
    'waiting_for_approval', (select count(*) from content_items c where c.brand_id = p_brand and c.status = 'needs_approval'),
    'recent_published', coalesce((select jsonb_agg(x) from (
        select channel, type, title, published_url, published_at from content_items c
        where c.brand_id = p_brand and c.published_at >= (select cur_from from b)
        order by published_at desc limit 15) x), '[]'::jsonb)
  );
$$;

revoke all on function public.get_weekly_metrics(text, int) from public, anon, authenticated;
grant execute on function public.get_weekly_metrics(text, int) to service_role;
