-- Sales department, phase 1: Lead generation (stories S-01, S-02, S-03, S-10, S-12).
-- Adds sales_ tables and the AG-17 row only. No marketing table is changed.
-- RLS is on with no policies: these tables hold business contacts and are read only by the server (service role).

create table public.sales_segments (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null references public.brands(id),       -- unit that sells and sends
  offer       text not null check (length(trim(offer)) > 0),
  sector      text not null check (length(trim(sector)) > 0),
  city        text not null check (length(trim(city)) > 0),
  country     text not null default 'India',
  ideal       text not null default '',                          -- who is a good fit, in plain words
  status      text not null default 'active' check (status in ('active', 'paused')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index sales_segments_uni on public.sales_segments (brand_id, lower(offer), lower(sector), lower(city));

create table public.sales_accounts (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null references public.brands(id),
  segment_id  uuid references public.sales_segments(id),
  company     text not null,
  name_key    text not null,                                     -- normalised name, for duplicates
  sector      text not null default '',
  city        text not null default '',
  city_key    text not null default '',
  website     text,
  domain      text,
  source_url  text,                                              -- link, or empty for CSV rows with a written source
  source_note text not null check (length(trim(source_note)) > 0),
  captured_on date not null,
  added_by    text not null check (added_by in ('finder', 'csv', 'manual')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index sales_accounts_uni on public.sales_accounts (name_key, city_key);
create index sales_accounts_segment on public.sales_accounts (segment_id);
create index sales_accounts_brand on public.sales_accounts (brand_id);

create table public.sales_contacts (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.sales_accounts(id) on delete cascade,
  name        text not null default '',
  role        text not null default '',
  email       text,
  phone       text,
  basis       text not null check (length(trim(basis)) > 0),     -- why we may hold it
  source_url  text,
  verified    boolean not null default false,                    -- seen on the source page by the server
  created_at  timestamptz not null default now()
);
create index sales_contacts_account on public.sales_contacts (account_id);

create table public.sales_opportunities (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.sales_accounts(id) on delete cascade,
  brand_id       text not null references public.brands(id),
  offer          text not null,
  stage          text not null default 'found'
                 check (stage in ('found','qualified','contacted','replied','call_booked','proposal_sent','won','lost','parked')),
  score          int not null default 0 check (score between 0 and 100),
  score_reasons  jsonb not null default '[]'::jsonb,
  value_inr      numeric check (value_inr >= 0),
  next_action    text,
  next_action_on date,
  lost_reason    text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint sales_lost_needs_reason check (stage <> 'lost' or length(trim(coalesce(lost_reason, ''))) > 0)
);
create unique index sales_opportunities_uni on public.sales_opportunities (account_id, lower(offer));
create index sales_opportunities_stage on public.sales_opportunities (stage);
create index sales_opportunities_brand on public.sales_opportunities (brand_id);

create table public.sales_activities (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.sales_accounts(id) on delete cascade,
  kind        text not null,
  note        text not null default '',
  actor       text not null default 'ceo',
  created_at  timestamptz not null default now()
);
create index sales_activities_account on public.sales_activities (account_id, created_at desc);

create table public.sales_suppressions (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('email', 'phone', 'domain', 'company')),
  value       text not null check (length(value) > 0),           -- stored normalised
  reason      text not null default '',
  created_at  timestamptz not null default now(),
  unique (kind, value)
);

create table public.sales_finder_runs (
  id          uuid primary key default gen_random_uuid(),
  segment_id  uuid not null references public.sales_segments(id),
  status      text not null default 'running' check (status in ('running', 'done', 'error')),
  requested   int not null,
  found       int not null default 0,
  added       int not null default 0,
  duplicates  int not null default 0,
  suppressed  int not null default 0,
  rejected    jsonb not null default '[]'::jsonb,                -- [{company, why}]
  searches    int not null default 0,
  error       text,
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);
create unique index sales_finder_one_running on public.sales_finder_runs (segment_id) where status = 'running';
create index sales_finder_runs_segment on public.sales_finder_runs (segment_id, started_at desc);

do $$
declare t text;
begin
  foreach t in array array['sales_segments','sales_accounts','sales_contacts','sales_opportunities',
    'sales_activities','sales_suppressions','sales_finder_runs']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['sales_segments','sales_accounts','sales_opportunities']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t||'_updated', t);
  end loop;
end $$;

-- AG-17 runs inside the Command Centre (not n8n), so its webhook_path is not "ag-run".
insert into public.agents (id, name, does, workflow, webhook_path, prompt_version, enabled, kind, output, division_id)
values ('AG-17', 'Prospect Finder', 'Finds businesses for a sector and city from public web pages, each with a source link; never contacts anyone',
        'command-centre', 'sales-finder', 'v1', true, 'analyst', 'none', 'sales')
on conflict (id) do nothing;
