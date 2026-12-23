-- Sales phase 2a: lead signals for small and medium businesses (no website + good reviews; website with weak search set-up).
-- Adds columns only. No marketing table is changed.
alter table public.sales_segments
  add column signal text not null default 'any' check (signal in ('any', 'no_website', 'weak_seo'));

alter table public.sales_accounts
  add column rating        numeric(2,1) check (rating between 0 and 5),
  add column review_count  int check (review_count >= 0),
  add column review_source text,                       -- link to the public page that shows the rating (not Google Maps)
  add column site_score    int check (site_score between 0 and 100),
  add column site_audit    jsonb;                      -- {score, issues[], checked_at}
