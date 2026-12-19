-- Newsletter sign-ups from the public /subscribe page (CEO, 19 Dec): our own consent record next to Brevo's list.
create table if not exists newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references brands(id),
  email text not null,
  first_name text,
  role text,
  consent_text text not null,
  consent_at timestamptz not null default now(),
  source text not null default 'subscribe_page',
  ip text,
  user_agent text,
  brevo_ok boolean not null default false,
  welcome_ok boolean not null default false,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand_id, email)
);
alter table newsletter_subscribers enable row level security;  -- service role only; no public policies
