-- Move the RLS helper out of the exposed API schema, so it cannot be called via /rest/v1/rpc
-- (Supabase advisor 0029). Policies reference the function by id, so they keep working.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
alter function public.has_brand_access(text) set schema private;
