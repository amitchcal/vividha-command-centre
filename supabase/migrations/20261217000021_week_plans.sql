-- US-29 (W7): one approved newsletter becomes a week plan. Day N carries one topic; its items
-- (YouTube Short, Instagram Reel, Facebook Reel; LinkedIn post on days 1, 3, 5) point back here.
create table public.week_plans (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references public.brands(id),
  newsletter_item_id uuid references public.content_items(id) on delete set null,
  issue_date date not null,
  start_date date not null,                       -- day 1; day N = start_date + N - 1
  status text not null default 'drafting'
    check (status in ('drafting', 'needs_approval', 'approved', 'rejected', 'done', 'failed')),
  topics jsonb not null default '[]'::jsonb,      -- [{day, rank, title, angle, why_it_matters, source_urls}]
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (newsletter_item_id)
);
alter table public.week_plans enable row level security;
create index week_plans_brand_idx on public.week_plans (brand_id, start_date desc);

alter table public.content_items
  add column if not exists week_plan_id uuid references public.week_plans(id) on delete set null,
  add column if not exists plan_day smallint check (plan_day between 1 and 7);
create index if not exists content_items_week_plan_idx on public.content_items (week_plan_id, plan_day);
