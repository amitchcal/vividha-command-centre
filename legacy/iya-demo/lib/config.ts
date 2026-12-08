// All settings come from environment variables (Vercel > Project > Settings > Environment Variables).
export const cfg = {
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  claudeModel: process.env.CLAUDE_MODEL || "claude-sonnet-5-5",
  // Alternative brain for the CoS/CMO when no Claude key is set.
  openaiKey: process.env.OPENAI_API_KEY || "",
  openaiModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
  supabaseUrl: process.env.SUPABASE_URL || "",
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  n8nBaseUrl: (process.env.N8N_BASE_URL || "").replace(/\/$/, ""),
  sharedSecret: process.env.DEMO_SHARED_SECRET || "",
  demoPassword: process.env.DEMO_PASSWORD || "",
  telegramChatId: process.env.TELEGRAM_CHAT_ID || "demo",
  // Optional links shown in the Results panel.
  sheetUrl: process.env.SHEET_URL || "",
  youtubeStudioUrl: process.env.YOUTUBE_STUDIO_URL || "https://studio.youtube.com",
  orderTimeoutMinutes: Number(process.env.ORDER_TIMEOUT_MINUTES || 5),
};

// The only agents the CMO may assign, and the n8n workflow each one runs.
export const AGENTS = {
  "DM-04": { name: "Content Writer", workflow: "M4", path: "agent-m4", does: "Writes a week of 7 social media posts into the Content sheet" },
  "DM-05": { name: "Video Producer", workflow: "M5", path: "agent-m5", does: "Writes a shot-by-shot Google Flow prompt pack for one faceless video from the newest post" },
  "DM-06": { name: "Publisher", workflow: "M6", path: "agent-m6", does: "Publishes the oldest Ready video from Drive to YouTube (private) with the AI label" },
} as const;
export type AgentId = keyof typeof AGENTS;
