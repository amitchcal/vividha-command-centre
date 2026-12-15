import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { McpServerConfig } from "./config";
import { errMsg, type ConnectorName } from "./types";

type Vars = Record<string, string | number>;

/** Replace {{var}} placeholders. A value that is exactly one placeholder keeps its original type. */
export function fill(value: unknown, vars: Vars): unknown {
  if (typeof value === "string") {
    const whole = value.match(/^\{\{(\w+)\}\}$/);
    if (whole && whole[1] in vars) return vars[whole[1]];
    return value.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars[k] ?? ""));
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, vars));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, vars)]));
  }
  return value;
}

/** Connects to configured MCP servers (stdio) on demand and closes them after each call. */
export class McpManager {
  constructor(private servers: McpServerConfig[], private hostEnv: NodeJS.ProcessEnv = process.env) {}

  enabledFor(connector: ConnectorName): McpServerConfig[] {
    return this.servers.filter((s) => s.enabled && s.usedBy.includes(connector));
  }

  private async withClient<T>(server: McpServerConfig, fn: (client: Client) => Promise<T>): Promise<T> {
    const env: Record<string, string> = {};
    for (const [childVar, hostVar] of Object.entries(server.env)) {
      const value = this.hostEnv[hostVar];
      if (!value) throw new Error(`env var ${hostVar} (required by MCP server "${server.name}") is not set`);
      env[childVar] = value;
    }
    const transport = new StdioClientTransport({ command: server.command, args: server.args, env });
    const client = new Client({ name: "ai-newsletter-generator", version: "1.0.0" });
    await client.connect(transport);
    try {
      return await fn(client);
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  /** Call the configured tool on the first enabled server that works. Returns the tool's text output. */
  async call(connector: ConnectorName, vars: Vars): Promise<{ server: string; text: string }> {
    const failures: string[] = [];
    for (const server of this.enabledFor(connector)) {
      try {
        const args = fill(server.tool.arguments, vars) as Record<string, unknown>;
        const result = await this.withClient(server, (c) =>
          c.callTool({ name: server.tool.name, arguments: args }, undefined, { timeout: 60_000 }),
        );
        const content = ((result as { content?: unknown[] }).content ?? []) as { type: string; text?: string }[];
        const text = content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
        if ((result as { isError?: boolean }).isError) throw new Error(text.slice(0, 300) || "tool reported an error");
        if (!text.trim()) throw new Error("tool returned no text content");
        return { server: server.name, text };
      } catch (e) {
        failures.push(`${server.name}: ${errMsg(e)}`);
      }
    }
    throw new Error(failures.join("; "));
  }

  /** List the tools of every enabled server (used by `npm run mcp:tools`). */
  async listTools(): Promise<{ server: string; tools: { name: string; description?: string }[] }[]> {
    const out = [];
    for (const server of this.servers.filter((s) => s.enabled)) {
      const tools = await this.withClient(server, async (c) => (await c.listTools()).tools);
      out.push({ server: server.name, tools: tools.map((t) => ({ name: t.name, description: t.description })) });
    }
    return out;
  }
}
