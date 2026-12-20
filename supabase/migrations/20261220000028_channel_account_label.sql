-- Which account each channel posts from, shown on every week item before approval (CEO, 20 Dec).
alter table public.channels add column if not exists account_label text;
update public.channels set account_ref = 'UCDe5XVOocuTtwzCTEFQFTbg', account_label = 'YouTube EduGem (@edugemyt)'
 where platform = 'youtube' and brand_id in ('vividha','accelpro');
update public.channels set account_label = 'Amit Chakraborty (personal LinkedIn)' where platform = 'linkedin_personal';
update public.channels set account_label = 'Amit''s Instagram (to confirm)' where platform = 'instagram' and brand_id = 'vividha';
update public.channels set account_label = 'Amit''s Facebook (to confirm)' where platform = 'facebook' and brand_id = 'vividha';
