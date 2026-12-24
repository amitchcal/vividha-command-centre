-- Unsubscribe record (CEO, 24 Dec): everyone who left the newsletter, synced from Brevo every 6 hours.
-- Kept as history: a person who rejoins keeps the row, with resubscribed_at set.
create table if not exists newsletter_unsubscribes (
  id uuid primary key default gen_random_uuid(),
  brand_id text not null references brands(id),
  email text not null,
  first_name text,
  reason text not null default 'unsubscribed',   -- unsubscribed (left the list) | blocked (unsubscribed from all Brevo email)
  unsubscribed_at timestamptz not null,           -- Brevo's last change on the contact: the unsubscribe time, to within a few hours
  detected_at timestamptz not null default now(),
  resubscribed_at timestamptz,
  unique (brand_id, email)
);
alter table newsletter_unsubscribes enable row level security;  -- service role only
alter table newsletter_subscribers add column if not exists unsubscribed_at timestamptz;

select cron.schedule('newsletter-unsub-sync', '15 */6 * * *', $$
  select net.http_post(url := 'https://vividha-command-centre.vercel.app/api/newsletter/unsubscribes', headers := '{"content-type":"application/json"}'::jsonb, body := '{}'::jsonb);
$$);
