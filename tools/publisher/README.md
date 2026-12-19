# Automatic posting (Phase 3)

Posts CEO-approved, due week-plan items to YouTube, Instagram, Facebook and LinkedIn through Composio.
Design and decisions: Super Agent project doc `claude/phase3-automatic-posting-design.md`.

## Safe by default
Nothing posts unless **all** of these are true:
1. GitHub repository variable `PUBLISH_ENABLED` = `true` (scheduled runs), and `PUBLISH_DRY_RUN` = `false`.
2. The channel on the Command Centre Channels page has status **Connected**, a Composio connection ID and **Auto-publish** ticked.
3. The item was approved, is due (not more than 6 hours late) and has the day's video attached (video channels).
4. LinkedIn drafts have no `[YouTube link]` or `[my experience …]` placeholder left.

## Commands
- `npm test`: offline tests (mocks only).
- `npm run check`: lists Composio connections and channel settings (read-only).
- `npm run publish`: one publishing pass (respects the switches above).

## Manual runs (GitHub › Actions › Automatic posting › Run workflow)
- `check`: confirm the key and connections.
- `dry_run`: shows what would post; changes nothing on the platforms.
- `post` + `item_id` + `youtube_privacy=private`: one real test post.
