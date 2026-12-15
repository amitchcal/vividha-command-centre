import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CONNECTOR_NAMES } from "./types";
import { ROOT } from "./paths";

const serverSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  command: z.string().min(1),
  args: z.array(z.string()).default([]),
  /** child env var name -> host env var name. Secrets are referenced by name only. */
  env: z.record(z.string()).default({}),
  enabled: z.boolean().default(false),
  usedBy: z.array(z.enum(CONNECTOR_NAMES)).min(1),
  /** Tool to call. String values may use {{query}}, {{since}}, {{limit}}. */
  tool: z.object({ name: z.string().min(1), arguments: z.record(z.unknown()).default({}) }),
});

const connectorsSchema = z.object({
  web: z.object({ maxUses: z.number().int().min(1).max(10).default(5) }).default({}),
  arxiv: z.object({
    categories: z.array(z.string()).default(["cs.AI", "cs.LG", "cs.CL"]),
    candidates: z.number().int().min(5).max(100).default(40),
    pick: z.number().int().min(1).max(10).default(5),
  }).default({}),
  github: z.object({
    topics: z.array(z.string()).default(["llm", "ai-agents", "generative-ai", "machine-learning"]),
    dateField: z.enum(["created", "pushed"]).default("created"),
    lookbackDays: z.number().int().min(1).max(365).default(30),
    minStars: z.number().int().min(0).default(50),
    limit: z.number().int().min(1).max(15).default(8),
  }).default({}),
  producthunt: z.object({
    topic: z.string().default("artificial-intelligence"),
    lookbackDays: z.number().int().min(1).max(30).default(7),
    limit: z.number().int().min(1).max(15).default(8),
  }).default({}),
  x: z.object({
    accounts: z.array(z.string()).max(15).default([]),
    lookbackDays: z.number().int().min(1).max(14).default(7),
    limit: z.number().int().min(1).max(15).default(8),
  }).default({}),
}).default({});

const configSchema = z.object({
  servers: z.array(serverSchema).default([]),
  connectors: connectorsSchema,
});

export type AppConfig = z.infer<typeof configSchema>;
export type McpServerConfig = z.infer<typeof serverSchema>;

/** Load and validate mcp_config.json from the project root. */
export function loadConfig(file = path.join(ROOT, "mcp_config.json")): AppConfig {
  const parsed = configSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid mcp_config.json: ${issues}`);
  }
  return parsed.data;
}
