import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { fetchText } from "../lib/http";
import { parseJsonFrom } from "../lib/json";
import { promptSection } from "../lib/prompts";
import type { Item } from "../lib/types";
import type { Connector } from "./types";
import { renderItems, researchWithMcp, themesBlock } from "./common";

const PickSchema = z.object({ papers: z.array(z.object({ id: z.string(), summary: z.string(), impact: z.string() })) });
const clean = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

export const arxivConnector: Connector = {
  name: "arxiv",
  title: "Top AI Papers (arXiv)",
  file: "arxiv_papers.md",
  async research(themes, ctx) {
    const viaMcp = await researchWithMcp("arxiv", themes, ctx);
    if (viaMcp) return viaMcp;

    const cfg = ctx.config.connectors.arxiv;
    const cats = cfg.categories.map((c) => `cat:${c}`).join("+OR+");
    const xml = await fetchText(
      `https://export.arxiv.org/api/query?search_query=${cats}&sortBy=submittedDate&sortOrder=descending&max_results=${cfg.candidates}`,
    );
    const feed = new XMLParser({ ignoreAttributes: false }).parse(xml).feed;
    const entries = [feed?.entry ?? []].flat() as Record<string, any>[];
    if (!entries.length) throw new Error("arXiv returned no entries");

    const candidates = entries.map((e) => ({
      url: clean(e.id).replace("http://", "https://").replace(/v\d+$/, ""),
      title: clean(e.title),
      abstract: clean(e.summary).slice(0, 700),
      published: clean(e.published).slice(0, 10),
      authors: [e.author ?? []].flat().map((a: any) => clean(a.name)).filter(Boolean),
    }));
    const byUrl = new Map(candidates.map((c) => [c.url, c]));

    // arXiv has no popularity ranking, so the model picks from the newest submissions by relevance to the themes.
    const reply = await ctx.llm.complete({
      purpose: "arxiv_pick",
      system: promptSection("stage1", "arxiv_pick").replace("{{pick}}", String(cfg.pick)),
      user: `Focus themes:\n${themesBlock(themes)}\n\n<candidates>\n${candidates.map((c) => JSON.stringify({ id: c.url, title: c.title, abstract: c.abstract })).join("\n")}\n</candidates>`,
      maxTokens: 3000,
    });
    const items: Item[] = [];
    for (const p of parseJsonFrom(reply, PickSchema).papers) {
      const c = byUrl.get(p.id);
      if (!c || items.length >= cfg.pick) continue;
      const authors = c.authors.length > 3 ? `${c.authors.slice(0, 3).join(", ")} et al.` : c.authors.join(", ");
      items.push({ title: c.title, summary: p.summary, impact: p.impact, url: c.url, extra: { Authors: authors, Published: c.published } });
    }
    if (!items.length) throw new Error("the model selected no valid papers");
    return `> Source: arXiv API. Method: the ${cfg.candidates} most recently submitted papers in ${cfg.categories.join(", ")}; arXiv has no popularity ranking, so ${items.length} were selected for relevance to this week's themes.\n\n${renderItems(items)}`;
  },
};
