import { connectors } from "../connectors";
import type { Connector } from "../connectors/types";
import { loadConfig, type AppConfig } from "./config";
import { loadEnv, type Env } from "./env";
import { AnthropicLLM, type LLM } from "./llm";
import { checkLinksOnline, type LinkChecker } from "./linkcheck";
import { McpManager } from "./mcp";

/** Everything the pipeline needs. Tests inject fixtures here; production uses createDeps(). */
export interface Deps {
  env: Env;
  config: AppConfig;
  llm: LLM;
  mcp: McpManager;
  connectors: Connector[];
  checkLinks: LinkChecker;
  now: () => Date;
}

export function createDeps(): Deps {
  const env = loadEnv();
  const config = loadConfig();
  return {
    env,
    config,
    llm: new AnthropicLLM(env),
    mcp: new McpManager(config.servers),
    connectors,
    checkLinks: checkLinksOnline,
    now: () => new Date(),
  };
}
