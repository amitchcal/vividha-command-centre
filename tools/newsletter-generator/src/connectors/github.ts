import { fetchJson, isoDaysAgo } from "../lib/http";
import type { Item } from "../lib/types";
import type { Connector } from "./types";
import { renderItems, researchWithMcp } from "./common";

interface Repo { full_name: string; html_url: string; description: string | null; stargazers_count: number; language: string | null; created_at: string; pushed_at: string }

export const githubConnector: Connector = {
  name: "github",
  title: "Trending AI Repositories (GitHub)",
  file: "github_repos.md",
  async research(themes, ctx) {
    const viaMcp = await researchWithMcp("github", themes, ctx);
    if (viaMcp) return viaMcp;

    const cfg = ctx.config.connectors.github;
    const since = isoDaysAgo(ctx.now, cfg.lookbackDays).slice(0, 10);
    const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
    if (ctx.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${ctx.env.GITHUB_TOKEN}`;

    // GitHub has no official trending API: search per topic, filter by date, sort by stars, merge.
    const runs = await Promise.allSettled(
      cfg.topics.map((topic) => {
        const q = encodeURIComponent(`topic:${topic} ${cfg.dateField}:>${since} stars:>${cfg.minStars}`);
        return fetchJson<{ items: Repo[] }>(`https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=10`, { headers });
      }),
    );
    const ok = runs.filter((r): r is PromiseFulfilledResult<{ items: Repo[] }> => r.status === "fulfilled");
    if (!ok.length) throw (runs[0] as PromiseRejectedResult).reason;

    const merged = new Map<string, Repo>();
    for (const r of ok) for (const repo of r.value.items) merged.set(repo.full_name, repo);
    const top = [...merged.values()].sort((a, b) => b.stargazers_count - a.stargazers_count).slice(0, cfg.limit);
    if (!top.length) throw new Error("no repositories matched the search filters");

    const items: Item[] = top.map((r) => ({
      title: r.full_name,
      summary: r.description || "No description provided.",
      url: r.html_url,
      extra: { Stars: r.stargazers_count.toLocaleString("en-US"), Language: r.language ?? "n/a", Created: r.created_at.slice(0, 10) },
    }));
    return `> Source: GitHub Search API (GitHub has no official trending API). Method: repositories tagged with any of ${cfg.topics.map((t) => `\`${t}\``).join(", ")}, with ${cfg.dateField} date after ${since} and more than ${cfg.minStars} stars, sorted by stars.\n\n${renderItems(items)}`;
  },
};
