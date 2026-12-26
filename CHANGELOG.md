# Changelog

## 0.11.4 — 26 Dec 2026
- Newsletter generator: "Read the source" buttons (never "Read the full story"); an **In 30 seconds** three-bullet summary in the Introduction; Big Story opens with **Why you should care**; headlines and subject lines lead with the consequence for the reader and a sourced number where there is one.
- Email shell moved to the v3 design: About us with AccelSmith/AccelPro logos linking to their sites (wording as on the sites), icon-only social row. New weekly extras slot (`templates/extras.html`): podcast card and "From our workshop" video cards.
- `/go/<slug>` short links (table `short_links`) so a sent email's podcast/video links can be switched to YouTube after posting.

## 0.11.3 — 24 Dec 2026
- Sign-up page redesigned for sharing: black and gold, two columns on desktop (what you get, author) with the form card; on phones the form comes right after the headline. Optional phone fields grouped; social icons and AccelSmith/AccelPro links in the footer.

## 0.11.2 — 24 Dec 2026
- Unsubscribe record: everyone who leaves the newsletter is synced from Brevo every 6 hours (and on "Check Brevo now"), shown on the Subscribers page with join and leave times; rejoins are kept as history. CSV export adds mobile, WhatsApp, offers consent and unsubscribed time.

## 0.11.1 · 24 Dec 2026
- **Sign-up form:** optional mobile and WhatsApp numbers ("same as mobile" tick box; 10-digit numbers saved as +91), and a separate, optional tick box to receive offers from Vividha Enterprise, AccelPro Academy and AccelSmith (never bundled with the newsletter consent). Stored with the time of consent; shown on the Subscribers page and in the new-subscriber note. Migration `20261224000035_subscriber_phone_marketing`.

## 0.11.0 · 24 Dec 2026
- **CEO approvals first:** CEO Home opens with "Waiting for your decision": every item from every unit and division (marketing posts, email replies, Sales drafts, week plans, failed posts), with Approve/Reject in place.
- **Blinking banner:** while anything waits, a banner blinks at the top of every Command Centre page until all is decided (no motion for people who turn motion off).
- **Week items sent back for approval** (for example when a day's video is attached) now appear in Pending and on Home one by one; the sidebar count, the banner and the Pending page use one source, so the numbers agree.
- **WhatsApp digest:** every 2 hours from 09:00 to 21:00 IST a schedule calls `/api/whatsapp/digest`; it sends the owner one "N items waiting" message with a link to Pending, only when the waiting set changed. Inactive until the WhatsApp settings and the `approvals_waiting` template are set up. Migration `20261224000034_wa_digest`.

## 0.10.0 · 23 Dec 2026 (branch sales/phase-2)
- **Lead signals:** a segment can now look for (a) well-rated local businesses with no website of their own, or (b) businesses whose own website is weakly set up for search. Ratings come from public listing pages (not Google Maps) and are labelled "check at source". The site check scores 12 weighted items out of 100.
- **Outreach drafts (AG-14):** one click writes a plain-text email draft for an opportunity. Drafts wait in Pending and the Outreach tab. Approve, then send by hand and mark sent. Follow-ups after 3 and 5 days, at most 3 emails, the last one a short close. Nothing is sent by the system. Opt-out is rechecked at draft, approve and mark-sent. Daily cap of 30 drafts.
- **Database:** migrations `20261224000032_sales_signals` (columns only) and `20261224000033_sales_outreach` (new table `sales_outreach_drafts`). No marketing table changed.
- **Safety fixes before merge:** the site check follows at most 3 redirects by hand and checks every hop; hostnames are resolved and loopback, private, link-local, CGNAT and IPv6 equivalents are refused. The Outreach page shows the rating source link and site-check gaps beside each draft. Ratings in drafts are named with their source. Draft word range is 40 to 110.
- **Reused from the OTK Vault:** `cold-email` (writing rules and cadence), `seo-audit` (weighted health score).

## 0.9.1 · 22 Dec 2026 (branch sales/phase-1b)
- **Sales, phase 1b.** "Which sectors should I test?" suggests sectors for a city from web research, each with a source link; one click adds it as a sector and city.
- **Delete** a business (with confirmation) and delete an empty sector and city. Opt-outs are always kept.
- **CSV template** download on the Import page.
- **Tests:** end-to-end sales test (`scripts/test-sales.mts`) added to `npm test`.
- **Database:** migration `20261222000030_sales_sector_ideas` adds `sales_sector_ideas`. No marketing table changed.

## 0.9.0 · 21 Dec 2026 (branch sales/phase-1)
- **Sales, phase 1: Lead generation.** New pages under `/sales`: pipeline board (S-02), Find prospects with sector and city settings (S-10, S-12), CSV import (S-01), Do not contact (S-03).
- **AG-17 Prospect Finder** runs inside the Command Centre on Claude web search (no n8n change). **AG-09 score** is rule based (0 to 100) with the reasons shown.
- **Database:** migration `20261221000029_sales_lead_generation` adds `sales_` tables and the AG-17 row. No marketing table changed.

## 0.8.1 · 13 Dec 2026
- **Competitor brief is monthly:** the schedule still fires on Wednesdays at 08:20 IST, but only the first Wednesday of the month runs; manual runs always go. Re-import `wf_feed_competitors`.
- **Support inbox for the core unit:** `info@vividhaenterprise.com` read with the new n8n login **Vividha · Inbox**. Re-import `wf_feed_support_inbox`.
- Outskill competitor link set to https://outskill.com/.
- **Send now (US-27):** Reports and Competitors can run the weekly report and the competitor brief at once for the open unit (n8n webhooks `feed-weekly-report`, `feed-competitors`). Re-import `wf_feed_weekly_report` and `wf_feed_competitors`.

## 0.8.0 · in progress
- **Core unit (US-24):** "Vividha Enterprise · Core (all modules)" is its own unit (`vividha`), a template copied from AccelPro's set-up with a Vividha profile and two sample posts. AccelPro Academy, AccelSmith and Affiqube are child units; AccelPro has every module on. Switched-off modules show as "Next phase" in the sidebar and on the page.
- **Unit switcher** switches on change and keeps the chosen unit after a reload (the old Switch button reset the dropdown).
- **Workflows:** core emails send from info@vividhaenterprise.com (Vividha · Send); the weekly report and competitor brief run for the core and AccelPro; the CEO bot accepts `core`. Re-import wf_act_email_send, wf_feed_weekly_report, wf_feed_competitors, wf_core_ceo_bot.
- **End-to-end tests (US-26):** Playwright suite on GitHub Actions (Actions › E2E › Run workflow).
- **UX review fixes (11 Dec):** readable Pending panel on Home; internal reports moved to a new **Reports** page with "Mark as read"; counts labelled by scope ("all units" vs "this unit"); test items hidden and deleted after each run; New post starts on LinkedIn → Post and resets the type with the channel; shorter unit names; plain-language Activity and Recent activity; "unit" wording throughout; calmer Health page; Agents table shows Running/Paused with details folded away; post page without internals; Delete for drafts and rejected items; competitor list with a bin toggle; dates shown in words; items from other units open in their own unit.
- **Role model (US-25):** CEO sees and approves everything; department heads (logins later) only their department. Checks wired into the sidebar, Pending actions and approvals.
- Vividha wordmark in the sidebar; "Business unit" switcher.

## 0.7.1 · 11 Dec 2026
- **Competitors page (US-23):** Marketing › Competitors lets you add, pause, edit and remove each brand's tracked competitors (name, public link, tier, note). Saves are audited.
- **Competitor feeder:** skips paused rows, tracks up to 8, passes tier and note to AG-13. Re-import `wf_feed_competitors`.
- **AccelPro competitors** reset to mid-range players: NovelVista, Outskill, Skill Nation, Hardik Raja, Freedom with AI, Digital Scholar, Cloud Train.
- **AG-13** output limit 16000 tokens. **AccelSmith** Brevo sender and list 3. Weekly report and competitor brief schedules published.

## 0.7.0 – Divisions and one pending-actions inbox (10 Dec 2026)

### Added
- Divisions: Sales, Marketing, Support, Operations, HR, Admin, Finance (`divisions` table; `agents.division_id`).
  Marketing is live; Sales (AG-09, AG-14) and Support (AG-15) are starting; the rest are placeholders with their planned capabilities. US-21.
- Sidebar grouped by division; division overview pages at `/d/<division>`; division cards on Home.
- Pending actions (`/pending` and on Home): every brand and division, oldest first, with division, brand, agent, requested time (IST) and age.
  Approve or Reject in place, with a 10-second undo and an optional reject reason. Failed publishes link to retry. US-22.
- Approving an email in the web app now follows through like Telegram: one-to-one emails are sent from the brand mailbox, newsletters become Brevo drafts.

### Changed
- The app is now "Vividha Command Centre"; the Agents page groups the team by division.
- AccelPro competitors (5 programmes) saved to the brand profile for the weekly competitor brief.

## 0.6.1 – Hostinger mail (10 Dec 2026)

### Changed
- `wf_act_email_send` replaces the Gmail draft workflow: approved emails are sent from the brand's Hostinger mailbox (SMTP) with a BCC copy.
- `wf_feed_support_inbox` reads the AccelPro and AccelSmith inboxes over IMAP and leaves their unread state untouched.
- Runner: no `temperature` for current Claude models; CEO bot accepts `accelsmith`; Approve buttons say what will happen.

## 0.6.0 – Feeders: the team works on its own schedule (10 Dec 2026)

### Added
- `wf_feed_weekly_report`: every Monday 08:10 IST, reads the week's numbers (`get_weekly_metrics`, current vs previous
  7 days) and starts AG-11 Analyst. The report arrives as an approval card. US-18.
- `wf_feed_competitors`: every Wednesday 08:20 IST, fetches the competitor pages listed in `brand_profiles.competitors`,
  strips them to text and starts AG-13 with the sources, so every claim in the brief carries its URL. US-19.
- `wf_feed_support_inbox`: polls the brand's Gmail inbox every 5 minutes, skips automated senders, mailing lists and
  promotions, and starts AG-15 for each real enquiry. The reply becomes a Gmail draft in the same thread after approval. US-15.
- `wf_act_newsletter`: an approved AG-08 newsletter becomes a Brevo **draft** campaign (subject, preheader, HTML,
  button, unsubscribe link, brand lists). Nothing is sent from n8n; the CEO sends it in Brevo. US-20.
- Runner: `payload.force_meta` pins facts the model must not change (recipient, thread id); it is kept out of the prompt.
- Database: `get_weekly_metrics(p_brand, p_days)` (service role only).
- Tests: 7 new e2e scenarios (19 checks) and 2 unit checks. All 74 checks pass (60 e2e, 14 unit).

### Changed
- Approved newsletters route to `act-newsletter` (CEO bot and web app); other emails still become Gmail drafts.
- Gmail drafts for replies are attached to the customer's thread.
- `brand_profiles.extras.brevo` holds Brevo delivery settings and is no longer shown to the model.
- `wf_core_health` has a unique webhook id, so importing it keeps the `core-health` path.

## 0.5.0 – Generic agent layer: one Runner for every writer (9 Dec 2026)

### Added
- `wf_agent_runner`: one n8n workflow serves AG-01…04 and AG-08…16 for every brand. Loads brand + profile + prompt with
  `get_agent_context`, calls Claude with a shared JSON output contract, checks the output (allowed channels and types,
  banned words, slugs), saves items as "Needs approval", sends one Telegram approval card per item, logs `agent_runs`,
  `events` and the work order, and tells the CEO about any failure verbatim. US-01, US-02, US-03, US-05, US-06, US-17.
- `wf_core_ceo_bot`: Approve/Reject buttons on Telegram (CEO chat only) via `decide_item`, and `/run <brand> <agent> <task>`
  to start any writer from mobile. US-03.
- `wf_act_email_draft`: approved outreach, support and lead replies become Gmail drafts with the brand's own credential;
  nothing is sent automatically. US-14, US-15.
- New agents AG-12 Landing Page Builder, AG-13 Competitive Intelligence, AG-14 Outreach Writer, AG-15 Support Desk,
  AG-16 Ads Planner. Default prompts for all 13 writers in `agent_prompts` (per-brand overrides supported).
- Public landing pages at `/p/<brand>/<slug>` (approved pages only). US-12.
- Agents page: "Run an agent" form. Post page: agent output details, warnings and the live page link.
- Brand profiles: offers, proof, competitors, extras, spelling. AccelPro profile for the course "AI for Non-Technical
  Executives and Managers"; AccelSmith (consulting) and Affiqube as draft profiles for the brand switch.
- Tests: 5 Runner scenarios in the local-n8n e2e (17 checks) and `n8n/test/units.mjs` for the CEO bot and email drafts
  (12 checks). All 53 checks pass, including the 28 existing publisher checks.
- Docs: docs/agent-runner.md; user stories US-12 to US-17; secret S-14 (Gmail).

### Changed
- Web approvals use `decide_item` (status, approval and audit row in one transaction); approved landing pages and
  internal briefs go live at once.
- Brand `consulting` renamed AccelSmith (accelsmith.com); AccelSmith and Affiqube set active for the brand switch.
- `content_items` gains channels `web`, `internal`, new types, `agent_id`, `meta`, `slug`.

## 0.4.0 – Command Centre web app (9 Dec 2026)

### Added
- One-place CEO console (Next.js, `apps/web`): sidebar, brand switcher (US-06), Home with KPIs, approval queue, ready/failed queue, go-live tracker and recent activity.
- Content: list with status and channel filters; New post; post page with edit, Approve/Reject with reason (US-03), Publish now (calls the agent's n8n webhook with `x-cc-secret`, US-04), Reset after failure, auto-refresh while publishing, full history.
- Media library with direct browser upload to Supabase Storage through a signed URL (no Vercel size limit).
- Channels page: account ID, n8n credential, status, daily limit, auto-publish per platform, with where-to-find help (US-05, US-10).
- Agents page (on/off, build state, last run) and Activity page (audit log plus agent events).

## 0.3.0 – AG-05 YouTube Publisher (8 Dec 2026)

### Added
- `wf_pub_youtube` (AG-05): resumable upload with per-brand Google credential, channel brand check, YouTube metadata limits, AI disclosure (`containsSyntheticMedia`), privacy by channel status, size cap. US-04, US-05, US-06.
- YouTube scenarios in the end-to-end tests (3 scenarios, 9 checks).

### Changed
- Claim check, result and run-logging Code nodes moved to `n8n/src/shared/`; agent id now comes from each workflow's Config. AG-06 re-tested: all checks pass.

## 0.2.0 – AG-06 Meta Publisher (8 Dec 2026)

### Added
- `wf_pub_meta` (AG-06): Facebook Page and Instagram publishing with claim, preflight (daily limit, content rules), per-brand credential, Page/Instagram brand check, Reel status polling, finish_publish, run and event logging. US-04, US-05, US-06.
- Build script `n8n/src/build.mjs`; Code-node logic kept as separate JS files.
- End-to-end tests in a local n8n against a mock Supabase and Meta API (5 scenarios, 17 checks, all passing).
- Docs: docs/ag-06-meta-publisher.md.

## 0.1.0 – Phase 0 foundations (8 Dec 2026)

### Added
- Monorepo layout; IYA demo moved to `legacy/iya-demo` as a pattern library.
- Supabase project `vividha-command-centre` (Mumbai): 18 tables, all with brand_id; RLS on every table; publish
  functions `claim_for_publish` / `finish_publish` (no double posts, brand check, audit row). US-04, US-05, US-06.
- Seed data: AccelPro (active, brand colours read from accelpro.academy), Affiqube and Consulting (inactive),
  AccelPro channels, agents AG-01 to AG-11.
- `/health` page and `/api/health`: Supabase, Claude, OpenAI, n8n, webhook round trip, Telegram, Brevo. US-05.
- Interim password sign-in (replaced by Supabase Auth in Phase 1).
- n8n `wf_core_health` workflow and the agent webhook contract.
- Hostinger setup script (hardening, n8n + Caddy HTTPS, nightly workflow backup to GitHub).
- Docs: user stories with acceptance criteria, secrets checklist, Phase 0 plan, cost estimate, demo script.

### Changed
- Build order: platform approvals first, then server, then agents in order of approval.

### Fixed
- Supabase advisor 0029: RLS helper moved to the `private` schema so it is not callable over the API.
