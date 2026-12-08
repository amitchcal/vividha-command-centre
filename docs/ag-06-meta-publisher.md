# AG-06 Meta Publisher (wf_pub_meta)

Publishes one approved content item to a brand's Facebook Page or Instagram account, then records the link.
Stories: US-04 (publish and log the link), US-05 (visible errors), US-06 (brand separation). File:
`n8n/workflows/00_Core/wf_pub_meta.json`, built from `n8n/src/wf_pub_meta/*.js` by `node n8n/src/build.mjs`.

## What it does

1. Receives `{ brand_id, content_item_id, work_order_id? }` on `POST /webhook/ag-06` (header `x-cc-secret`), or from **Run test**.
2. Claims the item with `claim_for_publish`: only an item in `scheduled` or `failed` status, of that brand, never published. A second call does nothing, so there are no double posts.
3. Preflight: the channel exists and is not disabled, the Page ID and Instagram ID are set, today's posts are under the channel's `daily_limit` (IST day), and the content fits (one image or video; Instagram caption up to 2,200 characters and 30 hashtags).
4. Opens the Page with the brand's own credential (`<Brand> · Meta`) and checks that the Page and its linked Instagram account match the channel settings. A mismatch stops the post.
5. Posts:
   - Facebook: text to `/feed`, an image to `/photos`, a video to `/videos`.
   - Instagram: creates a container, checks its status every 10 s (up to 5 min, for Reels), then publishes.
6. Calls `finish_publish` (status `published` or `failed`, the link, Meta's error text word for word, and an audit row), then writes `agent_runs` and `events`.

## Credentials (create once in n8n)

| n8n credential type | Name | Value |
| --- | --- | --- |
| Supabase API | `Core · Supabase` | Host `https://crxhjbilasvmemawgcsb.supabase.co`; Service Role Secret = the **legacy service_role** key (Supabase › Project Settings › API Keys › Legacy API keys) |
| Facebook Graph API | `AccelPro · Meta` | The System User token (or, for a first test, the user token from Graph API Explorer) |
| Header Auth | `Core · Command Centre secret` | Name `x-cc-secret`; value = `N8N_SHARED_SECRET` |

## Adding a brand

Set that brand's `facebook` and `instagram` rows in `channels` (Page ID and Instagram user ID in `account_ref`).
In n8n: duplicate **Page token · AccelPro**, rename it, set its credential to `<Brand> · Meta`, and add a rule
for the brand in **Pick brand credential**. Until then, the brand's items fail with a clear "No Meta credential" message.

## Tests

`node n8n/test/e2e.mjs` runs the real workflow in a local n8n against `n8n/test/mock-server.mjs` (mock Supabase and
Meta). Scenarios and results (8 Dec 2026, n8n 2.50.8):

| Scenario | Result |
| --- | --- |
| Facebook photo post | Pass: posted with the Page token, link stored, run and event logged |
| Instagram image (status polled until ready) | Pass |
| Instagram linked to a different account than configured | Pass: nothing posted, brand-check error stored |
| Daily limit reached | Pass: no Meta call, limit error stored |
| Item not claimable (already published or wrong brand) | Pass: no Meta call, skip logged |

## Known limits (v1)

- One image or one video per post; carousels come later.
- Meta's AI-content label is not set yet; add it once the parameter is confirmed in Meta's current docs.
- Failed runs keep their execution data in n8n, which includes the short-lived Page token. Keep n8n access to yourself.
