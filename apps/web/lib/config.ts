// All settings come from environment variables (Vercel > Project > Settings > Environment Variables).
// Server-only. Never import into a client component. See docs/secrets-checklist.md.
const env = (k: string, d = "") => (process.env[k] || d).trim();

export const cfg = {
  // AI brain (CoS, CMO). OpenAI is the fallback when the Claude call fails.
  anthropicKey: env("ANTHROPIC_API_KEY"),
  claudeModel: env("CLAUDE_MODEL", "claude-sonnet-5-5"),
  openaiKey: env("OPENAI_API_KEY"),
  openaiModel: env("OPENAI_MODEL", "gpt-4o-mini"),
  // Data
  supabaseUrl: env("SUPABASE_URL"),
  supabaseServiceKey: env("SUPABASE_SERVICE_ROLE_KEY"),
  // Publishable key: safe in the browser; used only for direct media uploads with a signed URL.
  supabasePublishableKey: env("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_cdldJCwJanRpE-rGEanbUA_D2kRIc6C"),
  mediaBucket: "media",
  // Automation (self-hosted n8n). Leave empty until the Hostinger server is live.
  n8nBaseUrl: env("N8N_BASE_URL").replace(/\/$/, ""),
  sharedSecret: env("N8N_SHARED_SECRET"),           // header x-cc-secret on every webhook, both ways
  // Channels checked by the health page (optional until each phase)
  telegramBotToken: env("TELEGRAM_BOT_TOKEN"),
  telegramChatId: env("TELEGRAM_CEO_CHAT_ID"),
  brevoKey: env("BREVO_API_KEY"),
  // Interim sign-in until Supabase Auth arrives in Phase 1 (US-06)
  adminPassword: env("CC_ADMIN_PASSWORD"),
  defaultBrand: env("DEFAULT_BRAND", "accelpro"),
};

export type Cfg = typeof cfg;
