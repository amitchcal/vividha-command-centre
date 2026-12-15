import { promptSection } from "../lib/prompts";
import type { Connector } from "./types";
import { groundedItems, renderForConnector, researchWithMcp, themesBlock } from "./common";

export const webConnector: Connector = {
  name: "web",
  title: "Web Research",
  file: "web_research.md",
  async research(themes, ctx) {
    const viaMcp = await researchWithMcp("web", themes, ctx);
    if (viaMcp) return viaMcp;
    // Direct path: the model's built-in web search tool. URLs must come from retrieved results.
    const { text, urls } = await ctx.llm.webSearch({
      system: promptSection("stage1", "web"),
      user: `Today is ${ctx.now.toISOString().slice(0, 10)}.\n\nFocus themes:\n${themesBlock(themes)}`,
      maxUses: ctx.config.connectors.web.maxUses,
    });
    const items = groundedItems(text, urls);
    return `> Source: Anthropic web search tool. Every URL below was returned by the search results.\n\n${renderForConnector("web", items)}`;
  },
};
