import { cfg } from "./config";

// Returns the first JSON object in the model's reply. Uses Claude when ANTHROPIC_API_KEY is set,
// otherwise OpenAI when OPENAI_API_KEY is set.
export async function askClaudeJson<T>(system: string, user: string, maxTokens = 1200): Promise<T> {
  if (!cfg.anthropicKey && cfg.openaiKey) return askOpenAiJson<T>(system, user, maxTokens);
  if (!cfg.anthropicKey) throw new Error("No ANTHROPIC_API_KEY or OPENAI_API_KEY is set.");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": cfg.anthropicKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: cfg.claudeModel,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text: string = (data.content || []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("Claude did not return JSON.");
  return JSON.parse(text.slice(start, end + 1)) as T;
}

async function askOpenAiJson<T>(system: string, user: string, maxTokens: number): Promise<T> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${cfg.openaiKey}` },
    body: JSON.stringify({
      model: cfg.openaiModel,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`OpenAI API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text: string = data.choices?.[0]?.message?.content || "";
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("OpenAI did not return JSON.");
  return JSON.parse(text.slice(start, end + 1)) as T;
}
