// Thin Composio REST client (v3.1). Two calls: run a named tool, or proxy a raw platform request
// where Composio adds the OAuth token. Keys never leave this process.
const BASE = "https://backend.composio.dev/api/v3.1";

export type ProxyReq = {
  endpoint: string;
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  body?: unknown;
  parameters?: { name: string; in: "header" | "query"; value: string }[];
};
export type ProxyRes = { status: number; data: any; headers: Record<string, string> };

export class Composio {
  constructor(private key: string, private f: typeof fetch = fetch) {}

  private async post(path: string, body: unknown): Promise<any> {
    const r = await this.f(`${BASE}${path}`, {
      method: "POST",
      headers: { "x-api-key": this.key, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    let j: any;
    try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 300) }; }
    if (!r.ok) throw new Error(`Composio ${path} HTTP ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
    return j;
  }

  /** Run a Composio tool. Throws when the tool reports failure. */
  async execute(slug: string, accountId: string, args: Record<string, unknown>): Promise<any> {
    const j = await this.post(`/tools/execute/${slug}`, { connected_account_id: accountId, arguments: args });
    if (j.successful === false) throw new Error(`${slug} failed: ${String(j.error ?? "no detail").slice(0, 300)}`);
    return j.data ?? {};
  }

  /** Raw platform request with Composio's stored token. */
  async proxy(accountId: string, req: ProxyReq): Promise<ProxyRes> {
    const j = await this.post(`/tools/execute/proxy`, { connected_account_id: accountId, ...req });
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(j.headers ?? {})) headers[k.toLowerCase()] = String(v);
    const res = { status: Number(j.status ?? 0), data: j.data, headers };
    if (res.status >= 400) throw new Error(`${req.method} ${req.endpoint} → ${res.status}: ${JSON.stringify(res.data).slice(0, 300)}`);
    return res;
  }

  /** Tool schema, used by the check command before the first real test. */
  async schema(slug: string): Promise<any> {
    const r = await this.f(`${BASE}/tools/${slug}?toolkit_versions=latest`, { headers: { "x-api-key": this.key } });
    if (!r.ok) throw new Error(`schema ${slug} HTTP ${r.status}`);
    return r.json();
  }
}
