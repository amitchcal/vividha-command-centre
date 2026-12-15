## Summary
Adds an automated weekly AI newsletter generator: a three-stage pipeline (research, editorial assembly, email design) with a local review dashboard for editing, preview, export and guarded sending. Default mode is dry-run; nothing sends without an explicit click and `SEND_MODE=live`.

## Architecture
- `src/connectors/*`: five adapters implementing `research(themes, ctx) -> Markdown`. Each uses an enabled MCP server from `mcp_config.json` or falls back to a direct API client. Failures become `UNAVAILABLE: reason` sections; run with `Promise.allSettled`.
- `src/agents/stage1-3`: theme synthesis and research; nine-section draft plus link grounding and reachability report; subject/preheader from the model with deterministic HTML/text rendering.
- `src/lib`: zod-validated env and config, MCP client wrapper, Anthropic client (model from env), link checker, email renderer and validator, mailer (dry-run `.eml`, Resend, SMTP).
- `src/server`: Express dashboard API bound to 127.0.0.1, token-protected.
- `public/`: dashboard in HTML, Tailwind CDN and vanilla JS.
- Dependency injection (`Deps`) lets `scripts/test-pipeline.ts` run everything offline.

## How to run locally
```bash
npm install
cp .env.example .env   # fill in values
npm test               # offline fixture test
npm start              # http://127.0.0.1:3000
npm run stage -- all   # or run stages from the CLI
```

## Environment variables
See `.env.example`. Required to run: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ADMIN_TOKEN`. Optional: `GITHUB_TOKEN`, `PRODUCTHUNT_TOKEN`, `X_BEARER_TOKEN`, mail settings (`SEND_MODE`, `MAIL_PROVIDER`, `MAIL_FROM`, `MAIL_TO`, `TEST_MAIL_TO`, `RESEND_API_KEY` or `SMTP_*`, `UNSUBSCRIBE_URL`).

## Known limitations
- X posts need an API plan that allows reading; expect "UNAVAILABLE" without one.
- arXiv has no popularity ranking; papers are chosen by the model from the newest submissions. GitHub "trending" is approximated via the search API.
- Example MCP servers in `mcp_config.json` are disabled templates; package names and tool schemas must be verified.
- Live sending is one message per recipient (small lists). Unresolved unsubscribe placeholder blocks live sends.
- Email client rendering has not been tested in real Gmail, Outlook or Apple Mail from this repo's tests.
- `npm audit` flags a zod advisory (SDKs require zod 3); inputs are size-limited.

## Manual test checklist
- [ ] `npm test` passes; `npm run typecheck` is clean.
- [ ] `.env` is not tracked; `git status` shows no `output/` files.
- [ ] Dashboard rejects requests with a wrong or missing token.
- [ ] Stage 1 with real keys writes five research files; a connector without a key shows UNAVAILABLE and the others still succeed.
- [ ] Stage 2 draft has the nine sections in order; `link_report.md` lists any broken or ungrounded link.
- [ ] Stage 3 HTML has no external CSS/JS; looks right at desktop and mobile widths.
- [ ] Dry-run test and final send write `.eml` files and send nothing.
- [ ] With `SEND_MODE=live` and a real `UNSUBSCRIBE_URL`: test email arrives in Gmail, Outlook and Apple Mail.
- [ ] Final send shows the confirm dialog and refuses without it.
