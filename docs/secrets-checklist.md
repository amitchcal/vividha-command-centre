# Secrets checklist

Rule: you paste every secret yourself, into Vercel environment variables or n8n credentials. Secrets never go into
the repo, chat, Telegram or Google Sheets. Store each one in your password manager as well.

| # | Secret | Where it comes from | Where it goes | Phase | Done |
| --- | --- | --- | --- | --- | --- |
| S-01 | Supabase secret (service role) key | Supabase › vividha-command-centre › Project Settings › API Keys | Vercel `SUPABASE_SERVICE_ROLE_KEY`; n8n credential `Core · Supabase` | 0 | ☐ |
| S-02 | Anthropic API key | console.anthropic.com › API keys (set a monthly spend limit) | Vercel `ANTHROPIC_API_KEY`; n8n Header Auth `Core · Anthropic` (header `x-api-key`) | 0 | ☐ |
| S-03 | Command Centre shared secret | `openssl rand -hex 24` | Vercel `N8N_SHARED_SECRET`; n8n Header Auth `Core · Command Centre secret` (header `x-cc-secret`) | 0 | ☐ |
| S-04 | CEO password (interim) | You choose, 16+ chars | Vercel `CC_ADMIN_PASSWORD` | 0 | ☐ |
| S-05 | n8n encryption key | Written by setup.sh to `/opt/vividha-n8n/.env` | Password manager only | 0 | ☐ |
| S-06 | n8n owner login | You choose at first visit | Password manager only | 0 | ☐ |
| S-07 | GitHub deploy key (backup) | Printed by setup.sh | GitHub › backup repo › Deploy keys (write) | 0 | ☐ |
| S-08 | OpenAI API key (optional) | platform.openai.com | Vercel `OPENAI_API_KEY` | 0 | ☐ |
| S-09 | Telegram bot token + your chat id | @BotFather; @userinfobot for the id | Vercel `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CEO_CHAT_ID`; n8n `Core · Telegram CEO bot` | 1 | ☐ |
| S-10 | Google OAuth client (YouTube) | Google Cloud › APIs & Services › Credentials | n8n `AccelPro · YouTube` | 2 | ☐ |
| S-11 | Meta app id/secret + Page token | developers.facebook.com › your app | n8n `AccelPro · Meta` | 2 | ☐ |
| S-12 | LinkedIn client id/secret | linkedin.com/developers › your app | n8n `AccelPro · LinkedIn` | 2 | ☐ |
| S-14 | Gmail OAuth (per brand) | Google Cloud › Credentials › OAuth client; enable the Gmail API | n8n `AccelPro · Gmail` (one per brand) | 1 | ☐ |
| S-13 | Brevo API key | Brevo › SMTP & API › API keys | Vercel `BREVO_API_KEY`; n8n `Core · Brevo` (Header Auth, name `api-key`). One Brevo account; each brand has its own lists in `brand_profiles.extras.brevo` | 3 | ☐ |

Rotation: rotate S-03 and S-04 every 90 days, and at once if a laptop or phone is lost.
