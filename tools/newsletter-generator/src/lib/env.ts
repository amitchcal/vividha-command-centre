import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().optional(),

  NEWSLETTER_NAME: z.string().default("The Weekly AI Brief"),
  UNSUBSCRIBE_URL: z.string().default("{{unsubscribe_url}}"),
  // Brand look (CEO, 19 Dec): logo URL (hosted PNG) and the footer contact line; both optional.
  NEWSLETTER_LOGO_URL: z.string().default(""),
  NEWSLETTER_CONTACT: z.string().default("info@vividhaenterprise.com"),
  NEWSLETTER_SIGNATURE: z.string().default("Amit Chakraborty, Vividha Enterprise"),

  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ADMIN_TOKEN: z.string().optional(),

  SEND_MODE: z.enum(["dry-run", "live"]).default("dry-run"),
  MAIL_PROVIDER: z.enum(["resend", "smtp"]).default("resend"),
  MAIL_FROM: z.string().optional(),
  MAIL_TO: z.string().optional(),
  TEST_MAIL_TO: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: z.enum(["true", "false"]).optional(),

  GITHUB_TOKEN: z.string().optional(),
  PRODUCTHUNT_TOKEN: z.string().optional(),
  X_BEARER_TOKEN: z.string().optional(),

  OUTPUT_DIR: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

/** Parse env vars; empty strings (e.g. `KEY=`) count as unset. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ""));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}
