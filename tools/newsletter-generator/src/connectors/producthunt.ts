import { fetchJson, isoDaysAgo } from "../lib/http";
import { UnavailableError, type Item } from "../lib/types";
import type { Connector } from "./types";
import { renderItems, researchWithMcp } from "./common";

const QUERY = `query TopAI($after: DateTime!, $topic: String, $first: Int!) {
  posts(order: VOTES, postedAfter: $after, topic: $topic, first: $first) {
    edges { node { name tagline description votesCount url } }
  }
}`;

interface Node { name: string; tagline: string; description: string | null; votesCount: number; url: string }

export const productHuntConnector: Connector = {
  name: "producthunt",
  title: "Top AI Products (Product Hunt)",
  file: "product_hunt.md",
  async research(themes, ctx) {
    const viaMcp = await researchWithMcp("producthunt", themes, ctx);
    if (viaMcp) return viaMcp;

    const token = ctx.env.PRODUCTHUNT_TOKEN;
    if (!token) throw new UnavailableError("PRODUCTHUNT_TOKEN is not set");
    const cfg = ctx.config.connectors.producthunt;
    const after = isoDaysAgo(ctx.now, cfg.lookbackDays);

    const res = await fetchJson<{ data?: { posts: { edges: { node: Node }[] } }; errors?: { message: string }[] }>(
      "https://api.producthunt.com/v2/api/graphql",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: QUERY, variables: { after, topic: cfg.topic, first: cfg.limit } }),
      },
    );
    if (res.errors?.length) throw new Error(`Product Hunt API error: ${res.errors[0].message}`);
    const nodes = (res.data?.posts.edges ?? []).map((e) => e.node);
    if (!nodes.length) throw new Error("Product Hunt returned no posts for this window");

    const items: Item[] = nodes.map((n) => ({
      title: n.name,
      summary: [n.tagline, n.description].filter(Boolean).join(" — ").slice(0, 400),
      url: n.url,
      extra: { Votes: String(n.votesCount) },
    }));
    return `> Source: Product Hunt API v2 (GraphQL). Method: posts in topic \`${cfg.topic}\` launched since ${after.slice(0, 10)}, ordered by votes.\n\n${renderItems(items)}`;
  },
};
