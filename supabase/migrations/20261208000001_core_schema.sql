-- Vividha Marketing Command Centre: core schema (Phase 0)
-- Traceability: US-01..US-11 (see docs/user-stories.md). Every business table carries brand_id (US-06).
-- Writes from the Next.js server and n8n use the service role (bypasses RLS). The browser uses the
-- signed-in CEO's session, which RLS limits to the brands listed in app_users.

create extension if not exists pgcrypto;

-- ---------- Shared helpers ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- ---------- Brands (business lines) ----------
create table public.brands (
  id          text primary key check (id ~ '^[a-z0-9_]+$'),        -- e.g. 'accelpro'
  name        text not null,
  domain      text,
  n8n_folder  text not null,                                        -- e.g. '10_AccelPro'
  status      text not null default 'inactive' check (status in ('active','inactive')),
  theme       jsonb not null default '{}'::jsonb,                   -- colours, fonts, logo path
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.brand_profiles (
  brand_id        text primary key references public.brands(id) on delete cascade,
  tagline         text,
  audience        text,
  voice           text,
  tone            text not null default 'professional',
  hinglish        boolean not null default false,                   -- optional Hinglish tone setting
  locale          text not null default 'en-IN',
  currency        text not null default 'INR',
  timezone        text not null default 'Asia/Kolkata',
  pillars         jsonb not null default '[]'::jsonb,               -- content pillars
  banned_words    text[] not null default '{}',
  ctas            jsonb not null default '[]'::jsonb,
  posting_limits  jsonb not null default '{}'::jsonb,               -- {"instagram": 2, ...} per day
  updated_at      timestamptz not null default now()
);

-- ---------- App users and roles (single CEO now; ready for more roles) ----------
create table public.app_users (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  role        text not null default 'ceo' check (role in ('ceo','manager','editor','viewer')),
  brand_ids   text[] not null default '{}',                         -- empty + role ceo = all brands
  telegram_chat_id text,
  created_at  timestamptz not null default now()
);

-- ---------- Channels (connection health per brand and platform, US-05/US-06) ----------
create table public.channels (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands(id) on delete cascade,
  platform         text not null check (platform in ('youtube','instagram','facebook','linkedin','linkedin_personal','email','telegram')),
  account_ref      text,                                            -- channel id, page id, org URN, sender
  credential_name  text,                                            -- n8n credential, "<Brand> · <Channel>"
  status           text not null default 'not_connected'
                   check (status in ('not_connected','pending_approval','limited','connected','error','disabled')),
  quota_note       text,
  daily_limit      int,
  auto_publish     boolean not null default false,                  -- US-10
  token_expires_at timestamptz,
  last_error       text,
  last_checked_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (brand_id, platform)
);

-- ---------- Agent registry (Agent Console) ----------
create table public.agents (
  id              text primary key,                                 -- 'AG-01'
  name            text not null,
  does            text not null,
  workflow        text not null,                                    -- 'wf_strategy_calendar'
  webhook_path    text not null,
  prompt_version  text not null default 'v1',
  enabled         boolean not null default true
);

-- ---------- Missions and work orders (US-01) ----------
create table public.missions (
  id           uuid primary key default gen_random_uuid(),
  brand_id     text not null references public.brands(id),
  goal         text not null,
  status       text not null default 'planning'
               check (status in ('planning','running','review','done','failed','cancelled')),
  brief        jsonb,                                               -- CoS brief
  plan         jsonb,                                               -- CMO campaign plan
  final_report text,
  source       text not null default 'web' check (source in ('web','telegram','schedule')),
  created_by   uuid references auth.users(id),
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);

create table public.work_orders (
  id           uuid primary key default gen_random_uuid(),
  brand_id     text not null references public.brands(id),
  mission_id   uuid not null references public.missions(id) on delete cascade,
  agent_id     text not null references public.agents(id),
  command      text not null,
  payload      jsonb not null default '{}'::jsonb,
  depends_on   uuid[] not null default '{}',
  status       text not null default 'waiting'
               check (status in ('waiting','queued','running','done','failed','cancelled')),
  result       jsonb,
  error        text,
  attempts     int not null default 0,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz
);

-- ---------- Agent runs (every n8n execution, US-05) ----------
create table public.agent_runs (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands(id),
  work_order_id    uuid references public.work_orders(id) on delete set null,
  agent_id         text not null references public.agents(id),
  n8n_execution_id text,
  prompt_version   text,
  status           text not null default 'running' check (status in ('running','success','error')),
  input            jsonb,
  output           jsonb,
  error            text,                                            -- platform error message, verbatim
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  duration_ms      int generated always as
                   ((extract(epoch from (finished_at - started_at)) * 1000)::int) stored
);

-- ---------- Content (US-02/US-03/US-04) ----------
create table public.content_items (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands(id),
  mission_id       uuid references public.missions(id) on delete set null,
  work_order_id    uuid references public.work_orders(id) on delete set null,
  channel          text not null check (channel in ('youtube','instagram','facebook','linkedin','linkedin_personal','email')),
  type             text not null check (type in ('post','carousel','reel','short','video','story','article','newsletter','reply')),
  pillar           text,
  title            text,
  body             text,
  hashtags         text[] not null default '{}',
  media_refs       jsonb not null default '[]'::jsonb,
  status           text not null default 'draft'
                   check (status in ('idea','draft','needs_approval','approved','scheduled','publishing','published','failed','rejected')),
  scheduled_at     timestamptz,
  published_at     timestamptz,
  published_url    text,
  platform_post_id text,
  ai_label         boolean not null default true,                   -- label AI media where supported
  idempotency_key  text not null unique default encode(gen_random_bytes(12), 'hex'),
  publish_attempts int not null default 0,
  last_error       text,
  version          int not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.approvals (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands(id),
  content_item_id  uuid not null references public.content_items(id) on delete cascade,
  decision         text not null check (decision in ('approved','rejected','edited')),
  reason           text,
  edited_body      text,
  decided_via      text not null check (decided_via in ('web','telegram','auto')),
  decided_by       uuid references auth.users(id),
  decided_at       timestamptz not null default now()
);

create table public.media_assets (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands(id),
  content_item_id  uuid references public.content_items(id) on delete set null,
  kind             text not null check (kind in ('image','video','clip','thumbnail','audio','pdf','prompt_pack')),
  storage_path     text,                                            -- Supabase Storage path
  drive_file_id    text,                                            -- or Google Drive id
  url              text,
  mime             text,
  bytes            bigint,
  ai_generated     boolean not null default true,
  meta             jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);

-- ---------- Leads and email (US-08) ----------
create table public.leads (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands(id),
  name             text,
  email            text,
  phone            text,
  source           text,                                            -- website, lead_magnet, ig_dm ...
  score            int not null default 0,
  stage            text not null default 'new'
                   check (stage in ('new','nurturing','engaged','qualified','customer','unsubscribed')),
  consent          boolean not null default false,
  consent_at       timestamptz,
  brevo_contact_id text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (brand_id, email)
);

create table public.lead_events (
  id          bigint generated always as identity primary key,
  brand_id    text not null references public.brands(id),
  lead_id     uuid not null references public.leads(id) on delete cascade,
  type        text not null,                                        -- captured, scored, email_sent, opened ...
  payload     jsonb,
  created_at  timestamptz not null default now()
);

create table public.email_campaigns (
  id                uuid primary key default gen_random_uuid(),
  brand_id          text not null references public.brands(id),
  content_item_id   uuid references public.content_items(id) on delete set null,
  kind              text not null check (kind in ('newsletter','nurture','transactional')),
  name              text not null,
  subject           text,
  body_html         text,
  brevo_campaign_id text,
  status            text not null default 'draft' check (status in ('draft','scheduled','sent','failed')),
  scheduled_at      timestamptz,
  sent_at           timestamptz,
  stats             jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now()
);

-- ---------- Analytics and reports (US-07) ----------
create table public.metrics_daily (
  brand_id     text not null references public.brands(id),
  channel      text not null,
  day          date not null,
  reach        int, impressions int, engagement int, clicks int, followers int, leads int,
  raw          jsonb,
  pulled_at    timestamptz not null default now(),
  primary key (brand_id, channel, day)
);

create table public.reports (
  id            uuid primary key default gen_random_uuid(),
  brand_id      text not null references public.brands(id),
  kind          text not null default 'weekly' check (kind in ('weekly','monthly','mission')),
  period_start  date,
  period_end    date,
  body_md       text not null,
  sent_via      text[] not null default '{}',
  created_at    timestamptz not null default now()
);

-- ---------- Event inbox (n8n callbacks to /api/events) and audit log ----------
create table public.events (
  id             bigint generated always as identity primary key,
  brand_id       text not null references public.brands(id),
  source         text not null,                                     -- agent id or 'system'
  work_order_id  uuid references public.work_orders(id) on delete set null,
  type           text not null,
  status         text,
  payload        jsonb,
  received_at    timestamptz not null default now()
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  brand_id    text references public.brands(id),                    -- null only for system-wide actions
  actor       text not null,                                        -- 'ceo', 'AG-05', 'system'
  action      text not null,                                        -- publish, approve, reject, connect ...
  entity      text not null,
  entity_id   text,
  details     jsonb,
  created_at  timestamptz not null default now()
);

-- ---------- Indexes ----------
create index on public.channels (brand_id);
create index on public.missions (brand_id, created_at desc);
create index on public.work_orders (mission_id);
create index on public.work_orders (brand_id, status);
create index on public.agent_runs (brand_id, agent_id, started_at desc);
create index on public.agent_runs (work_order_id);
create index on public.content_items (brand_id, status, scheduled_at);
create index on public.content_items (mission_id);
create index on public.content_items (work_order_id);
create index on public.approvals (content_item_id);
create index on public.approvals (brand_id);
create index on public.media_assets (content_item_id);
create index on public.media_assets (brand_id);
create index on public.leads (brand_id, stage);
create index on public.lead_events (lead_id);
create index on public.lead_events (brand_id);
create index on public.email_campaigns (brand_id);
create index on public.email_campaigns (content_item_id);
create index on public.reports (brand_id, created_at desc);
create index on public.events (brand_id, received_at desc);
create index on public.events (work_order_id);
create index on public.audit_log (brand_id, created_at desc);
create index on public.missions (created_by);
create index on public.approvals (decided_by);
create index on public.work_orders (agent_id);
create index on public.agent_runs (agent_id);

-- ---------- updated_at triggers ----------
create trigger trg_brands_upd   before update on public.brands         for each row execute function public.set_updated_at();
create trigger trg_profile_upd  before update on public.brand_profiles for each row execute function public.set_updated_at();
create trigger trg_channels_upd before update on public.channels       for each row execute function public.set_updated_at();
create trigger trg_content_upd  before update on public.content_items  for each row execute function public.set_updated_at();
create trigger trg_leads_upd    before update on public.leads          for each row execute function public.set_updated_at();
