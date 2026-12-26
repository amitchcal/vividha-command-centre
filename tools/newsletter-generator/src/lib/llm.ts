import Anthropic from "@anthropic-ai/sdk";
import type { Env } from "./env";

export type Purpose = "themes" | "structure" | "arxiv_pick" | "web" | "draft" | "design" | "topics" | "weekplan";

export interface CompleteRequest {
  purpose: Purpose;
  system: string;
  user: string;
  maxTokens?: number;
}

export interface LLM {
  complete(req: CompleteRequest): Promise<string>;
  /** Run the model with the server-side web search tool. Returns the text and every URL it retrieved or cited. */
  webSearch(req: { system: string; user: string; maxUses: number }): Promise<{ text: string; urls: string[] }>;
}

/** Anthropic-backed implementation. Model name comes from ANTHROPIC_MODEL, never hard-coded. */
export class AnthropicLLM implements LLM {
  private client?: Anthropic;
  constructor(private env: Env) {}

  private get api(): Anthropic {
    if (!this.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
    return (this.client ??= new Anthropic({ apiKey: this.env.ANTHROPIC_API_KEY }));
  }

  private get model(): string {
    if (!this.env.ANTHROPIC_MODEL) throw new Error("ANTHROPIC_MODEL is not set");
    return this.env.ANTHROPIC_MODEL;
  }

  async complete({ system, user, maxTokens = 4096 }: CompleteRequest): Promise<string> {
    // If the reply is cut off by the token limit (first live run, 19 Dec: stage 2 draft cut short and an empty
    // stage 3 reply), ask again once with three times the room before giving up.
    let limit = maxTokens;
    for (let attempt = 0; attempt < 2; attempt++) {
      // Streamed so long replies are allowed: the SDK refuses non-streamed calls with large max_tokens (26 Dec run).
      const res = await this.api.messages
        .stream({ model: this.model, max_tokens: limit, system, messages: [{ role: "user", content: user }] })
        .finalMessage();
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      if (res.stop_reason !== "max_tokens" || attempt === 1) {
        if (!text.trim()) console.warn(`Model returned no text (stop_reason ${res.stop_reason}, blocks: ${res.content.map((b) => b.type).join(",") || "none"})`);
        return text;
      }
      console.warn(`Reply hit the ${limit}-token limit; retrying with ${Math.min(limit * 3, 32000)}`);
      limit = Math.min(limit * 3, 32000);
    }
    return "";
  }

  async webSearch({ system, user, maxUses }: { system: string; user: string; maxUses: number }) {
    const messages: any[] = [{ role: "user", content: user }];
    const urls = new Set<string>();
    let text = "";
    // The server tool may pause a long turn; resume it a few times.
    for (let turn = 0; turn < 4; turn++) {
      const res: any = await this.api.messages.create({
        model: this.model,
        max_tokens: 4096,
        system,
        messages,
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: maxUses }],
      } as any);
      for (const block of res.content ?? []) {
        if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
          for (const r of block.content) if (r.url) urls.add(r.url);
        }
        if (block.type === "text") {
          text += block.text;
          for (const c of block.citations ?? []) if (c.url) urls.add(c.url);
        }
      }
      if (res.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: res.content });
    }
    return { text, urls: [...urls] };
  }
}
