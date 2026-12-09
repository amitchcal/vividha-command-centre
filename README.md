# Vividha Marketing Command Centre

Multi-brand AI marketing department for Vividha Enterprise Private Limited. The CEO sets a goal in the Command
Centre or on Telegram; the Chief of Staff and CMO turn it into work orders; n8n agents write, design, publish and
report; Supabase logs everything. Launch brand: AccelPro Academy. Affiqube is switched on by configuration only.

## Repository layout

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js Command Centre (deploy to Vercel with Root Directory = `apps/web`) |
| `supabase/migrations` | Database schema, RLS, publish functions, seed data (applied to project `vividha-command-centre`, Mumbai) |
| `n8n/workflows` | Agent workflows by folder (`00_Core`, `10_AccelPro`, …) and the webhook contract |
| `infra/hostinger` | One-time server setup, n8n + HTTPS, nightly workflow backup |
| `docs` | User stories, phase plans, secrets checklist, `agent-runner.md` (generic agent layer) |
| `legacy/iya-demo` | The IYA demo (Missions 3–6), kept as a pattern library; not built or deployed |

## Run locally

```bash
cd apps/web
npm install
cp .env.example .env.local   # fill in values (see docs/secrets-checklist.md)
npm run dev                  # http://localhost:3000/health
npm test                     # health logic tests
```

## Deploy (Vercel)

1. Vercel › Add New › Project › import this repo. Set **Root Directory** to `apps/web`.
2. Add the variables from `apps/web/.env.example`. Deploy.
3. Open `/health` and sign in with `CC_ADMIN_PASSWORD`.

## Phases

See `docs/phase-0.md` and `CHANGELOG.md`. Build order follows platform approvals.
