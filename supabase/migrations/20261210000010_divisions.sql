-- 0.7.0 Divisions: the Command Centre covers every function, not only Marketing.
-- Build order agreed with the CEO: Marketing → Sales → Support → Operations; HR, Admin, Finance planned.
-- Stories: US-21 (divisions in the sidebar), US-22 (one pending-actions inbox for all divisions).

create table if not exists public.divisions (
  id         text primary key check (id ~ '^[a-z_]+$'),
  name       text not null,
  sort       int  not null default 100,
  status     text not null default 'planned' check (status in ('live', 'starting', 'planned')),
  summary    text not null default '',
  planned    jsonb not null default '[]'::jsonb,   -- capabilities to build, shown on the division page
  created_at timestamptz not null default now()
);
alter table public.divisions enable row level security;

insert into public.divisions (id, name, sort, status, summary, planned) values
  ('marketing',  'Marketing',  10, 'live',     'Content, campaigns, newsletters, landing pages and analytics for every brand.',
   '["Paid ads publishing (Meta, Google)", "LinkedIn company page publishing", "Monthly content calendar on autopilot"]'),
  ('sales',      'Sales',      20, 'starting', 'Lead capture, scoring, outreach and follow-up until a booked conversation.',
   '["Lead pipeline board (new → contacted → booked → won)", "Lead scoring from form answers and email replies", "Follow-up sequences with approval", "Booking link and calendar sync", "Weekly pipeline report"]'),
  ('support',    'Support',    30, 'starting', 'Every customer enquiry answered quickly, in the brand voice, with your approval.',
   '["Ticket list with status and response time", "Saved answers (FAQ library) per brand", "WhatsApp and website chat enquiries", "Escalation rules for refunds and complaints"]'),
  ('operations', 'Operations', 40, 'planned',  'Onboarding, scheduling, delivery and fulfilment after a sale.',
   '["Student and client onboarding checklist", "Cohort and session scheduling", "Certificates and completion tracking", "Vendor and order tracking"]'),
  ('hr',         'HR',         50, 'planned',  'Hiring, onboarding and people records for a small team.',
   '["Job descriptions and screening questions", "Candidate tracker", "Onboarding documents"]'),
  ('admin',      'Admin',      60, 'planned',  'Company paperwork, compliance dates and shared documents.',
   '["Compliance calendar (ROC, GST, TDS dates)", "Document vault", "Subscriptions and renewals tracker"]'),
  ('finance',    'Finance',    70, 'planned',  'Invoices, payments received and monthly numbers.',
   '["Invoices from Razorpay and Cashfree payments", "Payment reminders", "Monthly profit and loss summary"]')
on conflict (id) do update set name = excluded.name, sort = excluded.sort, summary = excluded.summary, planned = excluded.planned;

alter table public.agents add column if not exists division_id text not null default 'marketing' references public.divisions(id);
update public.agents set division_id = 'sales'   where id in ('AG-09', 'AG-14');   -- Lead Manager, Outreach Writer
update public.agents set division_id = 'support' where id = 'AG-15';               -- Support Desk
