// Minimal Supabase REST client (service key; runs only in GitHub Actions).
import type { Env } from "./env.js";

export class Db {
  constructor(private env: Env, private f: typeof fetch = fetch) {}

  async req(method: string, path: string, body?: unknown, prefer = "return=representation"): Promise<any> {
    const r = await this.f(`${this.env.supabaseUrl}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: this.env.supabaseKey, authorization: `Bearer ${this.env.supabaseKey}`,
        "content-type": "application/json", prefer,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    if (!r.ok) throw new Error(`Supabase ${method} ${path.split("?")[0]} HTTP ${r.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }
  get = (p: string) => this.req("GET", p);
  patch = (p: string, b: unknown) => this.req("PATCH", p, b);
  insert = (p: string, b: unknown) => this.req("POST", p, b, "return=minimal");
}
