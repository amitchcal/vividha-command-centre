-- One business can be a lead for more than one unit (brand): duplicates are now per brand.
-- Opt-outs stay global (sales_suppressions has no brand).
drop index if exists public.sales_accounts_uni;
create unique index sales_accounts_uni on public.sales_accounts (brand_id, name_key, city_key);
