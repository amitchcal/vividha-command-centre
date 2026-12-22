-- Sales phase 1b: suggested sectors for an offer and city (story S-10). Server-only table, RLS on, no policies.
create table public.sales_sector_ideas (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null references public.brands(id),
  offer      text not null,
  city       text not null,
  country    text not null default 'India',
  sector     text not null,
  reason     text not null default '',
  source_url text not null,
  created_at timestamptz not null default now()
);
create index sales_sector_ideas_lookup on public.sales_sector_ideas (brand_id, lower(offer), lower(city));
alter table public.sales_sector_ideas enable row level security;
