-- WhatsApp "approvals waiting" digest (CEO, 24 Dec). Adds the 'digest' state kind and a schedule that calls the
-- Command Centre every 2 hours from 09:00 to 21:00 IST. The endpoint does nothing until WhatsApp is set up in Vercel.
alter table public.wa_state drop constraint if exists wa_state_kind_check;
alter table public.wa_state add constraint wa_state_kind_check check (kind in ('confirm', 'await_comment', 'notified', 'seen', 'digest'));

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 03:30, 05:30 ... 15:30 UTC = 09:00 to 21:00 IST.
select cron.schedule('wa-approvals-digest', '30 3-15/2 * * *',
  $$select net.http_post(url := 'https://vividha-command-centre.vercel.app/api/whatsapp/digest', body := '{}'::jsonb, headers := '{"content-type":"application/json"}'::jsonb)$$);
