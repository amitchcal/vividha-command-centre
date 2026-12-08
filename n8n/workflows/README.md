# n8n workflows

Every agent (AG-01 to AG-11) is one n8n workflow. Files here are the source of truth; the nightly backup
(infra/hostinger/backup-n8n.sh) captures anything changed in the n8n editor.

## Folders and naming

| Folder | Holds | Example |
| --- | --- | --- |
| `00_Core` | Shared workflows: health, Telegram CEO bot, error handler, scheduler | `wf_core_health` |
| `10_AccelPro` | AccelPro-specific copies only when a brand needs different logic | – |
| `20_Affiqube` | Same, for Affiqube (Phase 5) | – |
| `30_Consulting` | Same, for Consulting | – |

Agents are brand-agnostic by default: one `wf_content_write` serves every brand, and `brand_id` in the request
decides the profile, the credentials and the channel. A brand folder is used only when logic truly differs.

## Credentials

Name every credential `<Brand> · <Channel>`, for example `AccelPro · YouTube`, `AccelPro · Meta`, `Core · Telegram CEO bot`.
Never share one credential across brands. The Command Centre secret is a **Header Auth** credential:

- Name: `Core · Command Centre secret`
- Header name: `x-cc-secret`
- Value: the same string as `N8N_SHARED_SECRET` in Vercel

## Webhook contract (Command Centre → agent)

`POST https://<n8n>/webhook/<agent webhook_path>` with header `x-cc-secret` and body:

```json
{ "brand_id": "accelpro", "work_order_id": "uuid", "agent_id": "AG-02", "command": "write", "payload": {} }
```

The agent must:

1. Reply `200 {"accepted": true}` at once (long work continues in the background).
2. Check `brand_id` against the credential it is about to use; stop with an error if they differ.
3. Give every external API call an error branch that reports the platform's message verbatim (US-05).
4. Report back to `POST <Command Centre>/api/events` with header `x-cc-secret` (Phase 1):

```json
{ "brand_id": "accelpro", "work_order_id": "uuid", "agent_id": "AG-02", "type": "result", "status": "success|error", "payload": {}, "error": null }
```

5. Publishers (AG-05/06/07) must call `claim_for_publish` before posting and `finish_publish` after, so a retry never double-posts (US-04).

## Lessons carried over from the IYA demo

- One Telegram trigger per bot; never test Telegram triggers with "Execute workflow".
- System data lives in Supabase, never in Google Sheets with editable headers.
- Unaudited YouTube projects: uploads are private and capped per day until the audit passes.
