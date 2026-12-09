// Which agent publishes which channel, and how the Command Centre calls it (US-04, US-10).
// n8n webhook: POST {N8N_BASE_URL}/webhook/<agent path>, header x-cc-secret, body { brand_id, content_item_id }.
import { cfg } from "./config";
export * from "./content";

export async function callAgent(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  if (!cfg.n8nBaseUrl || !cfg.sharedSecret) return { ok: false, note: "N8N_BASE_URL and N8N_SHARED_SECRET are not set in Vercel." };
  try {
    const r = await fetch(`${cfg.n8nBaseUrl}/webhook/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-cc-secret": cfg.sharedSecret },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (r.status === 404) return { ok: false, note: `n8n has no active workflow at /webhook/${path}. Open it in n8n and switch it to Active.` };
    if (r.status === 403 || r.status === 401) return { ok: false, note: "n8n refused the secret. The x-cc-secret value must match N8N_SHARED_SECRET." };
    if (!r.ok) return { ok: false, note: `n8n answered HTTP ${r.status}` };
    return { ok: true, note: "Sent to n8n. The result appears here in about a minute." };
  } catch (e) {
    return { ok: false, note: `Could not reach n8n: ${e instanceof Error ? e.message : String(e)}` };
  }
}
