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

  // Projects with 2FA on require the connection's user_id alongside connected_account_id; looked up once per account.
  private users = new Map<string, string>();
  private async userOf(accountId: string): Promise<string | undefined> {
    if (this.users.has(accountId)) return this.users.get(accountId);
    try {
      const r = await this.f(`${BASE}/connected_accounts/${accountId}`, { headers: { "x-api-key": this.key } });
      if (!r.ok) return undefined;
      const j: any = await r.json();
      const u = j.user_id ?? j.userId ?? j.entity_id;
      if (u) this.users.set(accountId, String(u));
      return u ? String(u) : undefined;
    } catch { return undefined; }
  }
  private async who(accountId: string) {
    const user_id = await this.userOf(accountId);
    return user_id ? { connected_account_id: accountId, user_id } : { connected_account_id: accountId };
  }

  /** Run a Composio tool. Throws when the tool reports failure. */
  async execute(slug: string, accountId: string, args: Record<string, unknown>): Promise<any> {
    const j = await this.post(`/tools/execute/${slug}`, { ...(await this.who(accountId)), arguments: args });
    if (j.successful === false) throw new Error(`${slug} failed: ${String(j.error ?? "no detail").slice(0, 300)}`);
    return j.data ?? {};
  }

  /** Raw platform request with Composio's stored token. */
  async proxy(accountId: string, req: ProxyReq): Promise<ProxyRes> {
    // Composio v3.1 names the parameter location `type` (was `in`); map it here for every channel.
    const parameters = req.parameters?.map(({ name, in: type, value }) => ({ name, type, value }));
    const j = await this.post(`/tools/execute/proxy`, { ...(await this.who(accountId)), ...req, ...(parameters ? { parameters } : {}) });
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(j.headers ?? {})) headers[k.toLowerCase()] = String(v);
    const res = { status: Number(j.status ?? 0), data: j.data, headers };
    if (res.status >= 400) throw new Error(`${req.method} ${req.endpoint} → ${res.status}: ${JSON.stringify(res.data).slice(0, 700)}`);
    return res;
  }

  /** Tool schema, used by the check command before the first real test. */
  async schema(slug: string): Promise<any> {
    const r = await this.f(`${BASE}/tools/${slug}?toolkit_versions=latest`, { headers: { "x-api-key": this.key } });
    if (!r.ok) throw new Error(`schema ${slug} HTTP ${r.status}`);
    return r.json();
  }
}
