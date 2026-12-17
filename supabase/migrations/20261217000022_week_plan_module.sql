-- US-29: Week plan page in the Marketing menu.
insert into public.modules (key, label, division_id, href, sort, summary) values
  ('week_plan', 'Week plan', 'marketing', '/week', 15, 'Seven days of shorts and LinkedIn posts from each newsletter issue')
on conflict (key) do update set label = excluded.label, division_id = excluded.division_id, href = excluded.href, sort = excluded.sort, summary = excluded.summary;
