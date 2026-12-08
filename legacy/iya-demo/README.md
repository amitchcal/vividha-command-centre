# Marketing Command Centre (IYA demo)

One screen where Amit briefs an AI **Chief of Staff (O-01)**, who hands a brief to the **CMO (O-03)**, who assigns
work orders to three agents. Each agent starts a real n8n workflow and the result comes back here.

| Agent | Workflow (n8n, demo file) | Command sent |
|---|---|---|
| DM-04 Content Writer | M4 `Joybot_v2_agent.json` (webhook `agent-m4`) | the topic |
| DM-05 Video Producer | M5 `Joybot_v3_agent.json` (webhook `agent-m5`) | `video flow 30` (runs after DM-04) |
| DM-06 Publisher | M6 `mission6_agent.json` (webhook `agent-m6`) | `/post` |

Leads from affiqube.com arrive from the M3 workflow (`Joybot_v1b_Lead_PDF_Mail.json`) and show in the Leads panel.

## How it works

- `POST /api/instruct` – stores the instruction, then (in the background) the CoS writes the brief and the CMO
  creates work orders. Code, not AI, checks every order against the allowed agents and command shapes
  (`lib/agents.ts › sanitiseOrders`) before any webhook is called.
- `lib/orchestrator.ts` – starts orders, waits for dependencies (DM-05 waits for DM-04), fails orders that do not
  report within `ORDER_TIMEOUT_MINUTES`, and writes the final CMO summary and CoS report.
- `POST /api/events` – n8n callbacks; requires header `x-demo-secret` = `DEMO_SHARED_SECRET`.
- `GET /api/state` – polled every 2 s by the page.
- **Replay last run** – plays the last finished mission again on screen without calling n8n (demo fallback).
- If the Claude API fails, a simple rule-based planner takes over and the message is tagged "rule-based".

## Deploy (Vercel)

1. Vercel › Add New › Project › import `amitchcal/marketing-command-centre-IYA` (framework: Next.js).
2. Add the variables from `.env.example` (Settings › Environment Variables), then Deploy.
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase › project marketing-agent-IYA › Project Settings › API Keys (secret/service_role key).
   - `DEMO_SHARED_SECRET`: any random 32+ character string. The same value goes into the n8n Header Auth
     credential (name `x-demo-secret`).
3. Put your Vercel address into the "Report to Command Centre" / "Tell the Command Centre" nodes in n8n if it is not
   `https://marketing-command-centre-iya.vercel.app`.

The database tables are in `supabase/schema.sql` (already applied).

## Run locally

```
npm install
cp .env.example .env.local   # fill in values
npm run dev
```
