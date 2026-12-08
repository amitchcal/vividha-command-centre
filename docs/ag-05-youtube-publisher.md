# AG-05 YouTube Publisher (wf_pub_youtube)

Uploads one approved video to a brand's YouTube channel and records the link. Stories: US-04, US-05, US-06.
File: `n8n/workflows/00_Core/wf_pub_youtube.json`, built from `n8n/src/wf_pub_youtube/*.js` and `n8n/src/shared/*.js`.

## What it does

1. Receives `{ brand_id, content_item_id, work_order_id? }` on `POST /webhook/ag-05` (header `x-cc-secret`), or from **Run test**.
2. Claims the item with `claim_for_publish` (no double uploads; wrong brand cannot claim).
3. Preflight: the brand's `youtube` channel row exists with a valid channel ID (`UC…`, 24 characters), the daily limit is not reached, and the item has one video plus a title. It applies YouTube's limits: title up to 100 characters, description up to 5,000, tags up to 500 characters in total, no `<` or `>`.
4. Downloads the video (size cap set in Config, default 1,024 MB).
5. With the brand's own Google sign-in (`<Brand> · YouTube`): checks that the credential is signed in to this exact channel, starts a resumable upload with the title, description, tags, category 27 (Education), privacy and the AI disclosure (`containsSyntheticMedia`), then uploads the file.
6. Calls `finish_publish` with the watch link, then writes `agent_runs` and `events`.

**Privacy:** `public` only when the channel row's status is `connected`. Set that after Google's API audit passes. Until then uploads go up as `private` (YouTube forces this for unaudited projects anyway), and you click *Public* in YouTube Studio.

## Credential

| n8n credential type | Name | Set-up |
| --- | --- | --- |
| YouTube OAuth2 API | `AccelPro · YouTube` | Client ID and secret from Google Cloud (Web application client; redirect URI = the OAuth Redirect URL n8n shows). Sign in and choose the brand's channel |

Uses the same `Core · Supabase` and `Core · Command Centre secret` credentials as AG-06.

## Adding a brand

Set the brand's `youtube` row in `channels` (`account_ref` = channel ID). In n8n, copy the seven-node group ending in
"· AccelPro", rename it for the brand, set the credential on its three HTTP nodes to `<Brand> · YouTube`, connect it to a
new rule in **Pick brand credential**, and connect its exits to **Result** and **Upload result** as in the AccelPro group.
The group's Code nodes read only shared nodes, so they need no edits.

## Tests (8 Dec 2026, n8n 2.50.8, mock Google and Supabase)

| Scenario | Result |
| --- | --- |
| Upload: channel check, resumable session with metadata, file upload, link stored | Pass |
| Credential signed in to a different channel | Pass: nothing uploaded, brand-check error stored |
| Item without a video | Pass: no download, clear error stored |

## Known limits (v1)

- No thumbnail, playlist or scheduled publish time yet; those come next.
- Very large files are held in memory during upload; keep videos under the size cap on VM 2.
