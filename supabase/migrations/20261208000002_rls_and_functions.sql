-- Row-level security on brand_id (US-06, NFR-Security) + publish-safety functions (US-04, NFR-Reliability).

-- True when the signed-in user may see this brand. CEO with empty brand_ids = all brands.
create or replace function public.has_brand_access(p_brand text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.app_users u
    where u.user_id = (select auth.uid())
      and ((u.role = 'ceo' and cardinality(u.brand_ids) = 0) or p_brand = any(u.brand_ids))
  );
$$;
revoke all on function public.has_brand_access(text) from public, anon;
grant execute on function public.has_brand_access(text) to authenticated;

-- Enable RLS on every table. No anon policies at all: the public site never reads these tables.
do $$
declare t text;
begin
  foreach t in array array['brands','brand_profiles','app_users','channels','agents','missions','work_orders',
    'agent_runs','content_items','approvals','media_assets','leads','lead_events','email_campaigns',
    'metrics_daily','reports','events','audit_log']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Brand-scoped tables: signed-in users read and write only their brands.
do $$
declare t text;
begin
  foreach t in array array['brand_profiles','channels','missions','work_orders','agent_runs','content_items',
    'approvals','media_assets','leads','lead_events','email_campaigns','metrics_daily','reports','events']
  loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.has_brand_access(brand_id)))', t||'_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.has_brand_access(brand_id)))', t||'_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.has_brand_access(brand_id))) with check ((select public.has_brand_access(brand_id)))', t||'_update', t);
  end loop;
end $$;
-- Deletes stay server-side (service role) on purpose: nothing disappears from the browser by mistake.

create policy brands_select on public.brands for select to authenticated using ((select public.has_brand_access(id)));
create policy agents_select on public.agents for select to authenticated using (true);
create policy app_users_self on public.app_users for select to authenticated using (user_id = (select auth.uid()));
-- audit_log: read-only from the browser; only the server writes it.
create policy audit_select on public.audit_log for select to authenticated
  using (brand_id is not null and (select public.has_brand_access(brand_id)));

-- ---------- Publish safety ----------
-- Claims one item for publishing. Returns the row only if it was 'scheduled' (or 'failed' on retry)
-- and its brand matches the caller's brand, so a retry can never double-post and a wrong
-- credential can never publish another brand's item (blast-radius check from the risk list).
create or replace function public.claim_for_publish(p_item uuid, p_brand text)
returns setof public.content_items
language plpgsql security definer set search_path = '' as $$
begin
  return query
  update public.content_items
     set status = 'publishing', publish_attempts = publish_attempts + 1
   where id = p_item and brand_id = p_brand
     and status in ('scheduled','failed') and published_url is null
  returning *;
end $$;

-- Marks the result of a publish and writes the audit row in the same transaction.
create or replace function public.finish_publish(p_item uuid, p_ok boolean, p_url text, p_post_id text, p_error text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_brand text; v_channel text;
begin
  update public.content_items
     set status = case when p_ok then 'published' else 'failed' end,
         published_url = coalesce(p_url, published_url),
         platform_post_id = coalesce(p_post_id, platform_post_id),
         published_at = case when p_ok then now() else published_at end,
         last_error = case when p_ok then null else p_error end
   where id = p_item and status = 'publishing'
  returning brand_id, channel into v_brand, v_channel;

  if v_brand is null then
    raise exception 'Item % is not in publishing state', p_item;
  end if;

  insert into public.audit_log (brand_id, actor, action, entity, entity_id, details)
  values (v_brand, 'publisher', case when p_ok then 'publish' else 'publish_failed' end,
          'content_item', p_item::text,
          jsonb_build_object('channel', v_channel, 'url', p_url, 'error', p_error));
end $$;

-- Only the server (service role) may call the publish functions.
revoke all on function public.claim_for_publish(uuid, text) from public, anon, authenticated;
revoke all on function public.finish_publish(uuid, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.claim_for_publish(uuid, text) to service_role;
grant execute on function public.finish_publish(uuid, boolean, text, text, text) to service_role;
