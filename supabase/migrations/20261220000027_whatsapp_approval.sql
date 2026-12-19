-- WhatsApp approval (option 3, CEO 20 Dec): approvals may now come from WhatsApp; a small state table holds
-- the one-time confirm codes and the "type your change" wait, so a stray tap can never send an issue.

alter table public.approvals drop constraint if exists approvals_decided_via_check;
alter table public.approvals add constraint approvals_decided_via_check check (decided_via in ('web','telegram','auto','whatsapp'));

create or replace function public.decide_item(p_item uuid, p_decision text, p_via text, p_reason text default null)
returns public.content_items
language plpgsql security definer set search_path = '' as $$
declare v public.content_items;
begin
  if p_decision not in ('approved','rejected') then raise exception 'Bad decision %', p_decision; end if;
  if p_via not in ('web','telegram','auto','whatsapp') then raise exception 'Bad channel %', p_via; end if;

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
revoke all on function public.decide_item(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.decide_item(uuid, text, text, text) to service_role;

create table if not exists public.wa_state (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('confirm','await_comment','notified','seen')),
  content_item_id uuid references public.content_items(id) on delete cascade,
  code            text,                       -- one-time confirm code, or the WhatsApp message id for de-duplication
  expires_at      timestamptz not null,
  used_at         timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists wa_state_lookup_idx on public.wa_state (kind, code);
alter table public.wa_state enable row level security;
