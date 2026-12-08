-- Already applied to the Supabase project marketing-agent-IYA (ref xiztfprfvshbfdgodvbm) on 30 Nov 2026.
-- Kept here so the database can be rebuilt. Only the server (service role) reads/writes; RLS on, no public policies.
create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(), instruction text not null,
  status text not null default 'planning', brief jsonb, final_report text,
  is_replay boolean not null default false, created_at timestamptz not null default now(), finished_at timestamptz);
create table if not exists public.agent_messages (
  id bigint generated always as identity primary key,
  mission_id uuid not null references public.missions(id) on delete cascade,
  from_agent text not null, to_agent text not null, content jsonb not null, created_at timestamptz not null default now());
create table if not exists public.work_orders (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  agent text not null, workflow text not null, command text not null, depends_on text,
  status text not null default 'waiting', result jsonb, started_at timestamptz, finished_at timestamptz,
  created_at timestamptz not null default now());
create table if not exists public.events (
  id bigint generated always as identity primary key, source text not null, order_id uuid,
  type text not null, status text, payload jsonb, received_at timestamptz not null default now());
create table if not exists public.leads (
  id bigint generated always as identity primary key, name text, email_masked text,
  mail_status text, consent text, source text, created_at timestamptz not null default now());
create index if not exists work_orders_mission_idx on public.work_orders(mission_id);
create index if not exists agent_messages_mission_idx on public.agent_messages(mission_id);
alter table public.missions enable row level security;
alter table public.agent_messages enable row level security;
alter table public.work_orders enable row level security;
alter table public.events enable row level security;
alter table public.leads enable row level security;
