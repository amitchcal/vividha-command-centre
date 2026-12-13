-- Outskill competitor link set to https://outskill.com/ (CEO, 13 Dec 2026) for the core and AccelPro.
update brand_profiles bp set competitors = (
  select jsonb_agg(case when c->>'name' = 'Outskill' then c || '{"url":"https://outskill.com/"}'::jsonb else c end order by ord)
  from jsonb_array_elements(bp.competitors) with ordinality as t(c, ord)), updated_at = now()
where brand_id in ('accelpro', 'vividha');
