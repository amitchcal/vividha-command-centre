-- 0.8.0 · US-24 module switches per business unit, US-25 role model (provision; only the CEO login is active).

-- Core unit: the demo version with every module. AccelPro's live setup runs it (CEO decision, Option A, 11 Dec 2026).
alter table public.brands add column if not exists is_core boolean not null default false;
alter table public.brands add column if not exists unit_label text;
update public.brands set is_core = true,  unit_label = 'Vividha Enterprise · Core (all modules)' where id = 'accelpro';
update public.brands set is_core = false, unit_label = 'AccelSmith · Consulting'                 where id = 'consulting';
update public.brands set is_core = false, unit_label = 'Affiqube · Affiliate and digital marketing' where id = 'affiqube';

-- Module catalogue: one row per switchable page.
create table if not exists public.modules (
  key text primary key,
  label text not null,
  division_id text references public.divisions(id),
  href text not null,
  sort int not null default 100,
  summary text not null default ''
);
insert into public.modules (key, label, division_id, href, sort, summary) values
  ('content',     'Content',     'marketing', '/content',     10, 'Plan, write, approve and publish posts, emails and newsletters'),
  ('new_post',    'New post',    'marketing', '/content/new', 20, 'Write a post by hand or brief an agent'),
  ('media',       'Media',       'marketing', '/media',       30, 'Images and videos for posts'),
  ('channels',    'Channels',    'marketing', '/channels',    40, 'Social, email and Telegram channel set-up'),
  ('competitors', 'Competitors', 'marketing', '/competitors', 50, 'Competitor list and the AG-13 brief'),
  ('agents',      'Agents',      null,        '/agents',      80, 'AI agents, their prompts and test runs'),
  ('activity',    'Activity',    null,        '/activity',    90, 'Audit trail of every action'),
  ('health',      'Health',      null,        '/health',      95, 'Connections and workflow health')
on conflict (key) do update set label = excluded.label, division_id = excluded.division_id, href = excluded.href, sort = excluded.sort, summary = excluded.summary;

-- Switch per unit. No row = on. Core never has rows switched off.
create table if not exists public.brand_modules (
  brand_id text not null references public.brands(id) on delete cascade,
  module_key text not null references public.modules(key) on delete cascade,
  enabled boolean not null default true,
  note text,
  primary key (brand_id, module_key)
);
insert into public.brand_modules (brand_id, module_key, enabled, note) values
  ('consulting', 'channels',    false, 'Next phase: LinkedIn and email only, set up for consulting'),
  ('consulting', 'competitors', false, 'Next phase: consulting competitor set'),
  ('consulting', 'media',       false, 'Next phase: proposal and case-study assets'),
  ('affiqube',   'competitors', false, 'Next phase: affiliate-network competitor set'),
  ('affiqube',   'channels',    false, 'Next phase: Meta and Shopify channels for affiliate offers')
on conflict (brand_id, module_key) do update set enabled = excluded.enabled, note = excluded.note;

-- Roles (provision): extend the existing app_users table. Rows link to Supabase Auth users, added with real logins later.
-- Until then the password gate signs in as the CEO.
alter table public.app_users add column if not exists email text;
alter table public.app_users add column if not exists name text;
alter table public.app_users add column if not exists division_id text references public.divisions(id);
alter table public.app_users add column if not exists active boolean not null default true;
alter table public.app_users drop constraint if exists app_users_role_check;
alter table public.app_users add constraint app_users_role_check check (role in ('ceo','division_head','manager','editor','viewer'));
alter table public.app_users drop constraint if exists app_users_division_head_needs_division;
alter table public.app_users add constraint app_users_division_head_needs_division check (role <> 'division_head' or division_id is not null);

alter table public.modules enable row level security;
alter table public.brand_modules enable row level security;
