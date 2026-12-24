-- Sign-up form (CEO, 24 Dec): optional mobile and WhatsApp numbers, and a separate optional consent to receive offers.
alter table public.newsletter_subscribers
  add column if not exists mobile text,
  add column if not exists whatsapp text,
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists marketing_consent_text text,
  add column if not exists marketing_consent_at timestamptz;
