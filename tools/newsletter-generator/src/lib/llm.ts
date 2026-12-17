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
    const res = await this.api.messages.create({
      model: this.model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    });
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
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
