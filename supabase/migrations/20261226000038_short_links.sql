-- Stable newsletter links (CEO, 26 Dec): /go/<slug> redirects to target; targets can be changed after the email is sent.
create table if not exists short_links (
  slug text primary key,
  target text not null,
  note text,
  created_at timestamptz not null default now()
);
alter table short_links enable row level security;  -- service role only
insert into short_links (slug, target, note) values
  ('podcast-2026-12-27', 'https://crxhjbilasvmemawgcsb.supabase.co/storage/v1/object/public/media/vividha/podcast/2026-12-27.mp3', 'Podcast 27 Dec; switch to YouTube when posted'),
  ('ws-accelsmith-sales', 'https://accelsmith.com', 'Workshop video: sales follow-ups; switch to YouTube when posted'),
  ('ws-accelpro-execs', 'https://accelpro.academy', 'Workshop video: AI for executives and managers; switch to YouTube when posted')
on conflict (slug) do nothing;
