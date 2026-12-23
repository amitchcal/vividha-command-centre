-- Sales phase 2: outreach drafts. AG-14 writes a draft; nothing is sent. The CEO approves, then sends by hand and marks it sent.
-- RLS on with no policies: read and written by the server only (service role).
create table public.sales_outreach_drafts (
  id             uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.sales_opportunities(id) on delete cascade,
  account_id     uuid not null references public.sales_accounts(id) on delete cascade,
  contact_id     uuid references public.sales_contacts(id) on delete set null,
  brand_id       text not null references public.brands(id),
  step           int not null check (step between 1 and 3),     -- 1 first email, 2 and 3 follow-ups
  channel        text not null default 'email' check (channel = 'email'),
  to_email       text not null,
  subject        text not null check (length(trim(subject)) > 0),
  body           text not null check (length(trim(body)) > 0),
  facts          jsonb not null default '{}'::jsonb,            -- what the draft was allowed to use
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'sent_by_hand')),
  reject_reason  text,
  created_by     text not null default 'AG-14',
  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  sent_at        timestamptz,
  updated_at     timestamptz not null default now()
);
-- One waiting draft per opportunity, and each step is written once unless it was rejected.
create unique index sales_outreach_one_open on public.sales_outreach_drafts (opportunity_id) where status in ('pending', 'approved');
create unique index sales_outreach_one_step on public.sales_outreach_drafts (opportunity_id, step) where status <> 'rejected';
create index sales_outreach_status on public.sales_outreach_drafts (status, created_at);
alter table public.sales_outreach_drafts enable row level security;
create trigger sales_outreach_drafts_updated before update on public.sales_outreach_drafts for each row execute function public.set_updated_at();
