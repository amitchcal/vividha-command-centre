# Changelog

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
