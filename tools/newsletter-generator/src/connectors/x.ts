import { fetchJson, isoDaysAgo } from "../lib/http";
import { UnavailableError, type Item } from "../lib/types";
import type { Connector } from "./types";
import { renderItems, researchWithMcp } from "./common";

interface Tweet { id: string; text: string; created_at?: string; public_metrics?: { like_count: number; retweet_count: number; quote_count: number; reply_count: number } }

export const xConnector: Connector = {
  name: "x",
  title: "Top Posts from AI Voices (X)",
  file: "top_tweets.md",
  async research(themes, ctx) {
    const viaMcp = await researchWithMcp("x", themes, ctx);
    if (viaMcp) return viaMcp;

    const token = ctx.env.X_BEARER_TOKEN;
    if (!token) throw new UnavailableError("X_BEARER_TOKEN is not set (reading posts needs an X API plan that allows it)");
    const cfg = ctx.config.connectors.x;
    if (!cfg.accounts.length) throw new UnavailableError("no accounts configured in mcp_config.json (connectors.x.accounts)");

    const headers = { Authorization: `Bearer ${token}` };
    const names = cfg.accounts.map((a) => a.replace(/^@/, ""));
    const users = await fetchJson<{ data?: { id: string; username: string }[] }>(`https://api.x.com/2/users/by?usernames=${names.join(",")}`, { headers });
    const since = isoDaysAgo(ctx.now, cfg.lookbackDays);

    const timelines = await Promise.allSettled(
      (users.data ?? []).map(async (u) => {
        const r = await fetchJson<{ data?: Tweet[] }>(
          `https://api.x.com/2/users/${u.id}/tweets?max_results=10&exclude=retweets,replies&start_time=${since}&tweet.fields=created_at,public_metrics`,
          { headers },
        );
        return (r.data ?? []).map((t) => ({ user: u.username, tweet: t }));
      }),
    );
    const ok = timelines.filter((t): t is PromiseFulfilledResult<{ user: string; tweet: Tweet }[]> => t.status === "fulfilled");
    if (!ok.length) throw timelines.length ? (timelines[0] as PromiseRejectedResult).reason : new Error("none of the configured accounts were found");

    const score = (t: Tweet) => (t.public_metrics?.like_count ?? 0) + 2 * (t.public_metrics?.retweet_count ?? 0) + (t.public_metrics?.quote_count ?? 0);
    const top = ok.flatMap((r) => r.value).sort((a, b) => score(b.tweet) - score(a.tweet)).slice(0, cfg.limit);
    if (!top.length) throw new Error("no posts found in the time window");

    const items: Item[] = top.map(({ user, tweet }) => ({
      title: `@${user}`,
      summary: tweet.text,
      url: `https://x.com/${user}/status/${tweet.id}`,
      extra: {
        Likes: String(tweet.public_metrics?.like_count ?? 0),
        Reposts: String(tweet.public_metrics?.retweet_count ?? 0),
        Posted: (tweet.created_at ?? "").slice(0, 10),
      },
    }));
    return `> Source: X API v2. Method: original posts (no reposts or replies) from ${names.length} configured accounts since ${since.slice(0, 10)}, ranked by likes + 2×reposts + quotes. Post text is third-party content: paraphrase, don't copy.\n\n${renderItems(items)}`;
  },
};
