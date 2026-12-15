# Automated AI Newsletter Generator

Three sequential stages turn your editorial context into a reviewed, send-ready weekly email:

1. **Research** reads `/context`, picks 3–5 focus themes, then queries five sources in parallel (web, arXiv, GitHub, Product Hunt, X).
2. **Editorial assembly** writes a nine-section `final_draft.md` using only what the research found, then checks every link.
3. **Email design** renders `newsletter.html` (table layout, inline CSS) and `newsletter.txt`.

A local dashboard lets you run each stage, edit the draft, preview the email and send a test or final message. Nothing is ever sent automatically.

## Quick start

Requires Node.js 20 or newer.

```bash
npm install
cp .env.example .env        # then fill in the values below
npm test                    # offline fixture test, needs no keys
npm start                   # dashboard at http://127.0.0.1:3000
```

Minimum `.env` to run the pipeline: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ADMIN_TOKEN` (≥16 chars; `openssl rand -hex 24`).

## Getting each API key

| Variable | Where to get it | Needed for |
| --- | --- | --- |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Anthropic Console → API keys. Copy a current model id from the console's model list. | Everything. Also powers web search. |
| `GITHUB_TOKEN` | GitHub → Settings → Developer settings → Fine-grained tokens. No extra permissions needed. | Optional; raises search rate limits. |
| `PRODUCTHUNT_TOKEN` | Product Hunt → API dashboard → create an application → developer token. | Product Hunt section. |
| `X_BEARER_TOKEN` | X developer portal → project → app → bearer token. Reading posts usually needs a paid API plan. | Top Tweets section. |
| `RESEND_API_KEY` | resend.com → API Keys. Verify your sending domain first. | Sending with `MAIL_PROVIDER=resend`. |
| `SMTP_*` | Your mail provider's SMTP settings. | Sending with `MAIL_PROVIDER=smtp`. |

Any connector without credentials writes `## UNAVAILABLE: <reason>` into its file. Stage 2 then says that section is not covered; it never invents content.

## Running the stages

Each run writes to `output/YYYY-MM-DD/` (server-local date; override with `--date`).

```bash
npm run stage -- 1            # research
npm run stage -- 2            # editorial assembly + link check
npm run stage -- 3            # HTML + text
npm run stage -- all          # all three
npm run stage -- 2 --date 2026-01-12
```

Outputs: `focus_themes.md`, `web_research.md`, `arxiv_papers.md`, `github_repos.md`, `product_hunt.md`, `top_tweets.md`, `final_draft.md`, `link_report.md` (+ `link_report.json`), `newsletter.html`, `newsletter.txt`, `newsletter_meta.json`.

### How each source is queried

| Source | Method |
| --- | --- |
| Web | Anthropic web search tool. Every URL must appear in the retrieved results, otherwise the item is dropped. |
| arXiv | The newest submissions in configured categories; the model picks by relevance to the themes (arXiv has no popularity ranking). |
| GitHub | Search API per topic, filtered by creation (or push) date and minimum stars, sorted by stars. GitHub has no official trending API. |
| Product Hunt | GraphQL v2, topic filter, ordered by votes within the lookback window. |
| X | API v2 timelines of the configured accounts, ranked by engagement. |

Tune topics, categories, accounts, windows and limits in `mcp_config.json` → `connectors`.

## MCP servers

`mcp_config.json` → `servers` registers MCP servers declaratively. To use one, set `"enabled": true`; no code change. The connector named in `usedBy` then calls the server's tool, the model structures the raw output, and every URL is verified to be present in that output. If the MCP path fails, the connector falls back to its direct API client and logs why.

1. Set `command`, `args` and `env`. In `env`, the key is the variable the server expects; the value is the **name** of the variable in your `.env`. Secrets never go in the JSON.
2. Run `npm run mcp:tools` to list the real tool names, then set `tool.name` and `tool.arguments` (`{{query}}`, `{{since}}`, `{{limit}}` are available).

The three example servers are templates marked as unverified: confirm package names and tool schemas before enabling them.

## Dashboard

`npm start`, open the printed URL, paste your `ADMIN_TOKEN` and press Connect.

- Run stage 1, 2, 3 or all; see per-stage status, unavailable sources and the log.
- Edit `final_draft.md` and save. Re-run Stage 3 to refresh the preview.
- HTML (sandboxed iframe) and plain text side by side; download either.
- **Send test email** goes to `TEST_MAIL_TO`. **Send final email** asks for confirmation and goes to `MAIL_TO`.
- Default `SEND_MODE=dry-run` writes `test_email_preview.eml` / `final_email_preview.eml` into the issue folder and sends nothing. Real sending needs `SEND_MODE=live` in `.env` and is checked on the server.

Security: bound to `127.0.0.1`; every API call needs the token in an `x-admin-token` header (constant-time compare); loopback Host check against DNS rebinding; the final send needs `confirm: true`.

## Weekly schedule (optional)

Stop after Stage 3 and review in the dashboard. Example cron (Mondays 08:00 server time):

```cron
0 8 * * 1  cd /path/to/repo && /usr/bin/npm run stage -- all >> output/cron.log 2>&1
```

## Deployment notes

This is a single-user tool. The simplest and cheapest setup is to run it on your own machine and use the cron line above.

If you want it always on:

- **Small VPS** (Hetzner, DigitalOcean, AWS Lightsail, Oracle Cloud free tier): `npm ci --omit=dev`, run with `systemd` or `pm2`, keep `HOST=127.0.0.1`, and reach the dashboard through an SSH tunnel (`ssh -L 3000:127.0.0.1:3000 server`). For India-based use, pick a Mumbai or Bangalore region where offered (for example AWS `ap-south-1`, DigitalOcean BLR1). Check current pricing and regions before committing.
- **PaaS** (Fly.io, Render, Railway): attach a persistent volume for `output/` (set `OUTPUT_DIR`), set the variables as secrets, and keep the service private or behind HTTPS and an access proxy. Do not expose the dashboard publicly with only the token.
- Runtime uses `tsx`, which is a normal dependency, so `npm ci --omit=dev` is enough.

Sending: `SEND_MODE=live` refuses to send while the unsubscribe placeholder is unresolved. Set `UNSUBSCRIBE_URL` to a real link. Messages are sent one recipient at a time, which suits small lists. For large lists, load `newsletter.html` into your email service's broadcast tool instead.

## Project layout

```
src/server      Express app and entry point
src/agents      stage1, stage2, stage3, pipeline
src/connectors  one adapter per source, common helpers
src/lib         env, config, MCP client, LLM client, link check, email rendering, mail
public          dashboard (HTML, Tailwind CDN, vanilla JS)
prompts         stage1.md (sections), stage2.md, stage3.md
templates       sample_newsletter_template.md, email_shell.html
context         sample editorial inputs
fixtures        offline test data
scripts         test-pipeline.ts
mcp_config.json MCP servers and connector settings
```

## Testing

`npm test` runs all three stages and the dashboard API against fixtures with a stubbed model. Outbound network access is blocked inside the test, so it proves nothing external is called. It checks that all outputs exist, a failing connector does not stop the others, the nine sections are in order, links are grounded in the research, the HTML meets the email rules, and dry-run sending only writes an `.eml`. `npm run typecheck` runs the TypeScript compiler.

## Design notes and limits

- Stage 3 asks the model only for the subject line and preheader. Layout is rendered by code from a fixed template, so the HTML is consistent and validated (no external CSS or JS, 600px container, media query, preheader, alt text, unsubscribe).
- Research files are treated as untrusted data in the prompts. The grounding check (every draft URL must appear in the research files) is the hard guard.
- Link checks use HEAD with a GET fallback. Some sites block bots (HTTP 401/403/429); these are reported as warnings, not failures.
- Email compatibility is built to common best practice (tables, inline CSS, padded-cell buttons). Test in real Gmail, Outlook and Apple Mail with the test send before the first live send.
- The X connector will usually be unavailable without a paid API plan.
- `npm audit` reports a zod advisory about memory use on oversized validated collections. Inputs here are size-limited, and the Anthropic and MCP SDKs depend on zod 3, so it was left at 3.x.
