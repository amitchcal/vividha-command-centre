-- Subscribers page in the Marketing menu (CEO, 20 Dec).
insert into public.modules (key, label, division_id, href, sort, summary) values
  ('subscribers', 'Subscribers', 'marketing', '/subscribers', 16, 'Who joined the newsletter, with consent and welcome status')
on conflict (key) do update set label = excluded.label, division_id = excluded.division_id, href = excluded.href, sort = excluded.sort, summary = excluded.summary;
