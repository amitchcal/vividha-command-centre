import { z } from "zod";
import { parseJsonFrom } from "../lib/json";
import { isoDaysAgo } from "../lib/http";
import { promptSection } from "../lib/prompts";
import { errMsg, type ConnectorName, type Item, type Theme } from "../lib/types";
import { normUrl, urlsIn } from "../lib/urls";
import type { ConnectorContext } from "./types";

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export const themesBlock = (themes: Theme[]) => themes.map((t, i) => `${i + 1}. ${t.title} — ${t.reason}`).join("\n");

/** Template variables available to MCP tool arguments. */
export function buildVars(themes: Theme[], ctx: ConnectorContext) {
  return {
    query: `AI ${themes.slice(0, 3).map((t) => t.title).join(" ")}`.slice(0, 200),
    since: isoDaysAgo(ctx.now, 7).slice(0, 10),
    limit: 10,
  };
}

/** Render items as Markdown blocks. Every item ends with its source URL. */
export function renderItems(items: Item[]): string {
  return items
    .map((it, i) =>
      [
        `### ${i + 1}. ${oneLine(it.title)}`,
        `- **Summary:** ${oneLine(it.summary)}`,
        it.impact ? `- **Impact:** ${oneLine(it.impact)}` : "",
        ...Object.entries(it.extra ?? {}).map(([k, v]) => `- **${k}:** ${oneLine(v)}`),
        `- **Source:** ${it.url}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
}

/** Web research has two parts (big story + quick updates); the others are flat lists. */
export function renderForConnector(name: ConnectorName, items: Item[]): string {
  if (name !== "web") return renderItems(items);
  const big = items.find((i) => i.kind === "big_story") ?? items[0];
  const quick = items.filter((i) => i !== big).slice(0, 5);
  return [`## Big Story of the Week`, renderItems([big]), `## Quick Updates`, quick.length ? renderItems(quick) : "_No further updates found._"].join("\n\n");
}

const ItemsSchema = z.object({
  items: z.array(
    z.object({
      kind: z.enum(["big_story", "quick_update"]).optional(),
      title: z.string().min(1),
      summary: z.string().min(1),
      impact: z.string().optional(),
      url: z.string().url(),
      extra: z.record(z.string()).optional(),
    }),
  ),
});

/** Parse model output and drop every item whose URL was not in the retrieved material. Never invents sources. */
export function groundedItems(modelText: string, allowedUrls: string[]): Item[] {
  const allowed = new Set(allowedUrls.map(normUrl));
  const kept = parseJsonFrom(modelText, ItemsSchema).items.filter((i) => allowed.has(normUrl(i.url)));
  if (!kept.length) throw new Error("the model returned no items with a verifiable source URL");
  return kept;
}

/**
 * MCP path: call the enabled server's tool, then have the model structure the raw output.
 * Returns null when no server is enabled or the MCP path fails (caller falls back to the direct API).
 */
export async function researchWithMcp(name: ConnectorName, themes: Theme[], ctx: ConnectorContext): Promise<string | null> {
  if (!ctx.mcp.enabledFor(name).length) return null;
  try {
    const { server, text } = await ctx.mcp.call(name, buildVars(themes, ctx));
    const reply = await ctx.llm.complete({
      purpose: "structure",
      system: promptSection("stage1", "structure"),
      user: `Connector: ${name}\n\nFocus themes:\n${themesBlock(themes)}\n\n<raw_tool_output>\n${text.slice(0, 60_000)}\n</raw_tool_output>`,
      maxTokens: 4000,
    });
    const items = groundedItems(reply, urlsIn(text));
    return `> Source: MCP server "${server}". Structured by the model; every URL was verified to be present in the tool output.\n\n${renderForConnector(name, items)}`;
  } catch (e) {
    ctx.log(`${name}: MCP path failed (${errMsg(e)}); falling back to the direct API`);
    return null;
  }
}
