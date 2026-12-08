# Phase 0: Foundations

Status as of 8 Dec 2026. Order changed at the CEO's request: platform approvals first, then the server, then
build in the order approvals arrive.

## Tasks

| # | Task | Stories | Owner | Status |
| --- | --- | --- | --- | --- |
| P0-1 | Private monorepo (`apps/web`, `supabase`, `n8n`, `infra`, `docs`, `legacy/iya-demo`) | US-06 | Claude | Done locally; push once the private GitHub repo exists |
| P0-2 | Supabase `vividha-command-centre` (Mumbai, ap-south-1): 18 tables, RLS on brand_id, publish functions, seed data | US-04, US-06 | Claude | Done and tested |
| P0-3 | Server setup script, n8n + HTTPS, nightly workflow backup | NFR-Reliability | Claude (script), Amit (run) | Script ready; run after first platform approval |
| P0-4 | Register n8n Community edition, create folders | – | Amit | After server |
| P0-5 | Secrets checklist | NFR-Security | Claude | Done: docs/secrets-checklist.md |
| P0-6 | `/health` page and `/api/health` | US-05 | Claude | Done; builds and tests pass |
| P0-7 | Platform applications (YouTube, Meta, LinkedIn) | US-04 | Amit, guided by Claude | Next: Platform Approval Playbook |
| P0-8 | Running-cost estimate, demo script | NFR-Cost | Claude | Below |

## Database tests (run 8 Dec 2026, rolled back)

| Test | Result |
| --- | --- |
| Wrong brand tries to claim an AccelPro item | 0 rows: refused |
| First claim / second claim of the same item | 1 / 0: no double post |
| Retry after a successful publish | 0: refused |
| Audit row written on publish | 1 |
| User limited to Affiqube reads AccelPro content | 0 rows visible |
| Supabase security advisor | 0 warnings after moving the RLS helper to a private schema |

## Running cost estimate (INR per month)

| Item | Phase 0 | At full v1 | Note |
| --- | --- | --- | --- |
| Supabase | ₹0 | ₹0 | Free plan; free projects pause after a week of no use. Move to Pro (about USD 25) when you go live with leads |
| Vercel | ₹0 | ₹0 | Hobby plan (verify that commercial use is allowed under its terms; Pro if not) |
| Hostinger KVM 2 | ₹0 until bought | about ₹780 intro | Intro rate on a long plan; renewal is higher. Check the cart price |
| Claude API | about ₹0–200 | about ₹1,500–4,000 | Depends on posts per day; set a spend limit in the console |
| Brevo, Telegram, platform APIs | ₹0 | ₹0 | Free tiers |
| **Total** | **≈ ₹0–200** | **≈ ₹2,300–4,800** | Estimate only |

## Demo script (Phase 0, about 60 seconds)

1. "This is the foundation of Vividha's AI marketing department." Open `/health`.
2. Point at the green rows: Supabase in Mumbai, Claude API, n8n server, webhook round trip.
3. Scroll to "Channels by brand": AccelPro active, channels pending approval; Affiqube and Consulting inactive, ready to switch on by configuration.
4. Open Supabase Table Editor: show `brands`, `agents` (AG-01 to AG-11), and the RLS shield on each table.
5. "Next: platform approvals, then the agents."
