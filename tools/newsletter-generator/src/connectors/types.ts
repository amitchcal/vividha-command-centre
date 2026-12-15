import type { AppConfig } from "../lib/config";
import type { Env } from "../lib/env";
import type { LLM } from "../lib/llm";
import type { McpManager } from "../lib/mcp";
import type { ConnectorName, Log, Theme } from "../lib/types";

export interface ConnectorContext {
  config: AppConfig;
  env: Env;
  llm: LLM;
  mcp: McpManager;
  now: Date;
  log: Log;
}

/**
 * One research source. `research` returns Markdown (without the file title, which the
 * runner adds) or throws. Throwing `UnavailableError` marks the source as unavailable.
 */
export interface Connector {
  name: ConnectorName;
  title: string;
  file: string;
  research(themes: Theme[], ctx: ConnectorContext): Promise<string>;
}
