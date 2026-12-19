-- Phase 3 automatic posting (P3-03): one row per publish attempt, plus the Composio connection per channel.
-- Channels keep auto_publish = false until the CEO switches a channel on (after ~2 months of manual running).

create table if not exists public.publish_log (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands(id),
  content_item_id  uuid references public.content_items(id) on delete set null,
  channel          text not null,
  dry_run          boolean not null default true,
  outcome          text not null check (outcome in ('published','skipped','failed','dry_run')),
  detail           text,
  platform_post_id text,
  published_url    text,
  created_at       timestamptz not null default now()
);
create index if not exists publish_log_created_idx on public.publish_log (created_at desc);
alter table public.publish_log enable row level security;

-- Composio connected account per channel (not a secret: it only works with the API key).
alter table public.channels
  add column if not exists composio_account_id text;

-- Safety: make sure nothing is switched on by this migration.
update public.channels set auto_publish = false where auto_publish;
