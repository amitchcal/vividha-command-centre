// P3-05/P3-06: one publishing pass. Posts only CEO-approved items that are due, have their video,
// and whose channel has Auto-publish ON and status Connected. Master switch and dry run come from env.
import { pathToFileURL } from "node:url";
import { Composio } from "./composio.js";
import { Db } from "./db.js";
import { readEnv, type Env } from "./env.js";
import { publishFacebook } from "./channels/facebook.js";
import { publishInstagram } from "./channels/instagram.js";
import { publishLinkedIn, linkedinBlockers } from "./channels/linkedin.js";
import { publishYouTube } from "./channels/youtube.js";
import { videoUrl, type Channel, type Ctx, type Item, type Publisher } from "./types.js";

export const PUBLISHERS: Record<string, Publisher> = {
  youtube: publishYouTube, instagram: publishInstagram, facebook: publishFacebook, linkedin_personal: publishLinkedIn,
};
const ORDER = ["youtube", "instagram", "facebook", "linkedin_personal"]; // YouTube first: its link fills LinkedIn
const VIDEO_CHANNELS = new Set(["youtube", "instagram", "facebook"]);
export const MAX_ATTEMPTS = 3;

/** Why an item must not be posted now (null = OK to post). Pure, so it is unit-tested. */
export function checkItem(item: Item, ch: Channel | undefined, now: Date, env: Pick<Env, "staleHours" | "onlyItem">): string | null {
  if (!PUBLISHERS[item.channel]) return `no publisher for ${item.channel}`;
  if (!ch) return "channel not set up";
  if (!ch.auto_publish) return "Auto-publish is off for this channel";
  if (ch.status !== "connected") return `channel status is ${ch.status}`;
  if (!ch.composio_account_id) return "no Composio connection on the channel";
  if (!["approved", "scheduled"].includes(item.status)) return `status is ${item.status}`;
  if ((item.publish_attempts ?? 0) >= MAX_ATTEMPTS) return "too many failed attempts";
  if (env.onlyItem !== item.id) {
    if (!item.scheduled_at) return "no planned time";
    const t = Date.parse(item.scheduled_at);
    if (t > now.getTime()) return "not due yet";
    if (now.getTime() - t > env.staleHours * 3600_000) return `more than ${env.staleHours} h late; post by hand`;
  }
  if (VIDEO_CHANNELS.has(item.channel) && !videoUrl(item)) return "no video attached for this day";
  if (item.channel === "linkedin_personal") { const b = linkedinBlockers(item.body ?? ""); if (b) return b; }
  return null;
}

const FIELDS = "id,brand_id,channel,type,status,title,body,hashtags,meta,media_refs,scheduled_at,publish_attempts,plan_day,week_plan_id";

export type RunSummary = { checked: number; published: number; failed: number; dryRun: number; skipped: number };

export async function runOnce(env: Env, db: Db, composio: Composio, opts: { now?: Date; fetch?: typeof fetch; sleep?: Ctx["sleep"]; log?: (m: string) => void } = {}): Promise<RunSummary> {
  const log = opts.log ?? console.log;
  const sum: RunSummary = { checked: 0, published: 0, failed: 0, dryRun: 0, skipped: 0 };
  if (!env.enabled) { log("Automatic posting is switched off (PUBLISH_ENABLED is not true). Nothing to do."); return sum; }
  const now = opts.now ?? new Date();
  const ctx: Ctx = { composio, env, fetch: opts.fetch ?? fetch, log, sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))) };

  const channels: Channel[] = await db.get(`channels?brand_id=eq.${env.brand}&select=platform,status,auto_publish,account_ref,composio_account_id`);
  const byPlatform = new Map(channels.map((c) => [c.platform, c]));
  const since = new Date(now.getTime() - env.staleHours * 3600_000).toISOString();
  const filter = env.onlyItem
    ? `id=eq.${env.onlyItem}`
    : `status=in.(approved,scheduled)&scheduled_at=lte.${encodeURIComponent(now.toISOString())}&scheduled_at=gte.${encodeURIComponent(since)}`;
  const items: Item[] = await db.get(`content_items?brand_id=eq.${env.brand}&${filter}&channel=in.(${ORDER.join(",")})&select=${FIELDS}&order=scheduled_at.asc`);
  items.sort((a, b) => (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? "") || ORDER.indexOf(a.channel) - ORDER.indexOf(b.channel));
  log(`${items.length} item(s) due for ${env.brand}${env.dryRun ? " (dry run: nothing will be posted)" : ""}.`);

  const postedNow = new Set<string>(); // one post per channel per run, so a backlog goes out an hour apart
  for (const first of items) {
    sum.checked++;
    // Re-read: an earlier post this run (YouTube) may have filled this item's [YouTube link].
    const [item] = (await db.get(`content_items?id=eq.${first.id}&select=${FIELDS}`)) as Item[];
    if (!item) continue;
    const ch = byPlatform.get(item.channel);
    const why = postedNow.has(item.channel) ? "another post on this channel went out this run; next run" : checkItem(item, ch, now, env);
    if (why) {
      sum.skipped++;
      log(`skip ${item.channel} day ${item.plan_day ?? "-"} (${item.id.slice(0, 8)}): ${why}`);
      // Only record skips for channels that are switched on, so the log is not flooded while everything is off.
      if (ch?.auto_publish) await db.insert("publish_log", { brand_id: item.brand_id, content_item_id: item.id, channel: item.channel, dry_run: env.dryRun, outcome: "skipped", detail: why });
      continue;
    }
    if (env.dryRun) {
      sum.dryRun++; postedNow.add(item.channel);
      log(`DRY RUN would post ${item.channel} day ${item.plan_day ?? "-"} (${item.id.slice(0, 8)})`);
      await db.insert("publish_log", { brand_id: item.brand_id, content_item_id: item.id, channel: item.channel, dry_run: true, outcome: "dry_run", detail: `would post${videoUrl(item) ? " with video" : ""}` });
      continue;
    }
    // Claim the item so a parallel or repeated run can never post it twice.
    const claimed = await db.patch(`content_items?id=eq.${item.id}&status=in.(approved,scheduled)&select=id`,
      { status: "publishing", publish_attempts: (item.publish_attempts ?? 0) + 1, updated_at: new Date().toISOString() });
    if (!claimed?.length) { sum.skipped++; log(`skip ${item.id.slice(0, 8)}: already taken by another run`); continue; }

    try {
      const res = await PUBLISHERS[item.channel](item, ch!, ctx);
      await db.patch(`content_items?id=eq.${item.id}`, {
        status: "published", published_at: new Date().toISOString(), published_url: res.url, platform_post_id: res.postId, last_error: null,
      });
      await db.insert("publish_log", { brand_id: item.brand_id, content_item_id: item.id, channel: item.channel, dry_run: false, outcome: "published", platform_post_id: res.postId, published_url: res.url });
      if (item.channel === "youtube" && res.url && item.week_plan_id) await fillLinkedInLink(db, item, res.url);
      sum.published++; postedNow.add(item.channel);
      log(`posted ${item.channel} day ${item.plan_day ?? "-"}: ${res.url ?? res.postId}`);
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      const attempts = (item.publish_attempts ?? 0) + 1;
      await db.patch(`content_items?id=eq.${item.id}`, { status: attempts >= MAX_ATTEMPTS ? "failed" : "scheduled", last_error: msg });
      await db.insert("publish_log", { brand_id: item.brand_id, content_item_id: item.id, channel: item.channel, dry_run: false, outcome: "failed", detail: msg });
      sum.failed++;
      log(`FAILED ${item.channel} (${item.id.slice(0, 8)}), attempt ${attempts}/${MAX_ATTEMPTS}: ${msg}`);
    }
  }
  log(`Done: ${sum.published} posted, ${sum.dryRun} dry run, ${sum.failed} failed, ${sum.skipped} skipped.`);
  return sum;
}

async function fillLinkedInLink(db: Db, yt: Item, url: string) {
  const li: Item[] = await db.get(`content_items?week_plan_id=eq.${yt.week_plan_id}&plan_day=eq.${yt.plan_day}&channel=eq.linkedin_personal&select=id,body`);
  for (const l of li) if (l.body?.includes("[YouTube link]")) await db.patch(`content_items?id=eq.${l.id}`, { body: l.body.replaceAll("[YouTube link]", url) });
}

// CLI entry (GitHub Actions).
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const env = readEnv();
  if (env.enabled && (!env.supabaseUrl || !env.supabaseKey)) { console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing"); process.exit(1); }
  if (env.enabled && !env.dryRun && !env.composioKey) { console.error("COMPOSIO_API_KEY missing"); process.exit(1); }
  runOnce(env, new Db(env), new Composio(env.composioKey))
    .then((s) => { if (s.failed) process.exitCode = 1; })
    .catch((e) => { console.error(e); process.exit(1); });
}
