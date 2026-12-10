# Generic agent layer: Agent Runner, CEO bot, email drafts (0.5.0)

One n8n workflow writes for every brand and every writing agent. Brands differ only in data: their row in
`brand_profiles` and, if wanted, their own prompts in `agent_prompts`. Stories: US-01, US-02, US-03, US-06, US-12 to US-17.

## How a run flows

```
Command Centre "Run an agent"  ─┐
Telegram  /run accelpro AG-02 … ─┼─► wf_agent_runner (POST /webhook/ag-run)
CoS/CMO work orders             ─┘        │ get_agent_context(brand, agent)  → brand + profile + prompt
                                           │ Claude API (system = agent prompt + brand profile + output contract)
                                           │ parse + check → content_items (status "needs_approval")
                                           ▼
                          Telegram card per item: [✅ Approve] [❌ Reject]  ─► wf_core_ceo_bot
                                           │ decide_item(): status + approvals + audit in one transaction
                                           ├─ social posts → "Ready to publish" → AG-05/06/07 publish
                                           ├─ landing pages → live at /p/<brand>/<slug>
                                           ├─ briefs, plans, reports → done (CEO only)
                                           └─ outreach/support/lead emails → wf_act_email_draft → Gmail draft
```

## The agents it serves

| ID | Agent | Output (channel · type) | After approval |
| --- | --- | --- | --- |
| AG-01 | Strategist | internal · calendar (rows in `meta.calendar`) | CEO reference; rows feed AG-02 |
| AG-02 | Content Writer | linkedin / instagram / facebook / youtube · post, carousel, reel, short | Ready to publish |
| AG-03 | Video Producer | youtube · video_plan (Flow prompts in `meta.shots`) | Render in Google Flow, then AG-05 |
| AG-04 | Designer | internal · design_brief | CEO reference |
| AG-08 | Email Marketer | email · newsletter | Brevo (Phase 3) |
| AG-09 | Lead Manager | email · outreach_email with `meta.score` | Gmail draft |
| AG-10 | Community Agent | platform · reply | Publisher reply (Phase 4) |
| AG-11 | Analyst | internal · report | CEO reference |
| AG-12 | Landing Page Builder | web · landing_page | Live at `/p/<brand>/<slug>` |
| AG-13 | Competitive Intelligence | internal · brief (sources in the request) | CEO reference |
| AG-14 | Outreach Writer | email · outreach_email | Gmail draft |
| AG-15 | Support Desk | email · reply | Gmail draft |
| AG-16 | Ads Planner | internal · ad_plan | CEO reference; no money is spent |

## Request contract

`POST /webhook/ag-run`, header `x-cc-secret`, body:

```json
{ "brand_id": "accelpro", "agent_id": "AG-12", "task": "Landing page for the executive course",
  "payload": { "offer_id": "ai-exec", "page_type": "landing" }, "work_order_id": null, "notify": true }
```

## Add a new business area (no new workflow)

1. Add a row to `brands` (id, name, domain, theme) and fill its `brand_profiles` row: audience, voice, pillars, offers,
   proof (facts the agents may cite), CTAs, banned words, extras (brand-specific rules such as an affiliate disclosure).
2. Optional: give the brand its own wording for any agent: insert into `agent_prompts` with `brand_id` set. The Runner
   uses the brand's prompt when one is active, otherwise the default.
3. Publishing and Gmail drafts need the brand's own credentials. In each action workflow, copy the `· AccelPro` node,
   set its credential to `<Brand> · <Channel>`, and add the brand to `Pick brand credential`. (n8n cannot choose a
   credential from data; this is the only per-brand step.)

## Model per agent

Each prompt row names its model, so cost follows complexity: Haiku for short replies and scoring (AG-09, AG-10,
AG-14, AG-15), Opus for the monthly strategy and landing pages (AG-01, AG-12), Sonnet for the rest. Change the
`model` column to move an agent up or down; a brand override row can use a different model.

## Change a prompt

Insert a new row with a new `version` and set the old row's `active` to false. Every saved item records the
`prompt_version` in `meta`, so you can compare versions later.

## n8n setup on the server

| Credential | Type | Value |
| --- | --- | --- |
| `Core · Supabase` | Supabase API | project URL + secret (service role) key |
| `Core · Anthropic` | Header Auth | name `x-api-key`, value = Anthropic API key |
| `Core · Command Centre secret` | Header Auth | name `x-cc-secret`, value = `N8N_SHARED_SECRET` |
| `Core · Telegram CEO bot` | Telegram API | token of the CEO bot from @BotFather |
| `AccelPro · Gmail` | Gmail OAuth2 | the brand's Gmail account |

Then: import `wf_core_health.json`, `wf_agent_runner.json`, `wf_core_ceo_bot.json`, `wf_act_email_draft.json` into 00_Core
(Import from URL with the raw GitHub link works). Addresses are set for n8n at
`radiant-snapdragon-793869.hostingersite.com` and the Command Centre at `vividha-command-centre.vercel.app`;
change them in the Runner and CEO bot code nodes if either moves. Check `CEO_CHAT_ID`; publish all four.
Use a **new** bot for the CEO bot: one Telegram trigger per bot.

## Feeders and actions (0.6.0)

Feeders gather data on a schedule or from an inbox and hand it to the Runner; they never call Claude themselves.
Actions take an approved item somewhere; they never send or publish to an audience without the CEO.

| Workflow | Trigger | Gathers | Starts | Needs |
| --- | --- | --- | --- | --- |
| `wf_feed_weekly_report` | Monday 08:10 IST | `get_weekly_metrics` (this week vs last) | AG-11 → report for approval | Core · Supabase, Core · Command Centre secret |
| `wf_feed_competitors` | Wednesday 08:20 IST | Pages in `brand_profiles.competitors` | AG-13 → brief with citations | Same, plus competitor URLs in the profile |
| `wf_feed_support_inbox` | New unread email, every 5 min | Sender, subject, text, thread | AG-15 → reply for approval | AccelPro · Gmail, plus the two above |
| `wf_act_newsletter` | Approval of an AG-08 newsletter | Item + `extras.brevo` | Brevo draft campaign | Core · Brevo, `extras.brevo` |

Brands: add the brand id to `BRANDS` in the feeder's Config node. The inbox feeder needs one Gmail trigger and one
"Brand · <Name>" node per brand, because an n8n credential cannot be chosen from data.

Brevo settings per brand (Supabase, `brand_profiles.extras`):

```json
{ "brevo": { "sender_name": "AccelPro Academy", "sender_email": "hello@accelpro.academy", "list_ids": [2], "reply_to": "" } }
```

The sender must be verified in Brevo. These settings are delivery data, so the Runner keeps them out of the prompt.

Competitors (Supabase, `brand_profiles.competitors`): `["https://…"]` or `[{ "name": "…", "url": "https://…" }]`, up to 6 per run.

## Safety

- Nothing is posted, sent or published without the CEO's tap (web or Telegram). Emails stop at Gmail drafts.
- The CEO bot answers only the CEO chat id; other chats are ignored.
- Agents may cite only facts in the profile; banned words are flagged on the approval card.
- Every run writes `agent_runs` and `events`; failures reach the CEO on Telegram with the API's own message.
