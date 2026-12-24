// WhatsApp "approvals waiting" digest (CEO, 24 Dec): one message to the owner's own number when new items wait in any unit.
// Pure part (no database, no network) so it is unit-tested. The sender lives in waDigest.ts.
import crypto from "node:crypto";
import type { WaCfg } from "./whatsapp";

export type DigestRow = { id: string; division: string; kind: string };
export const DIGEST_MIN_GAP_MIN = 120;   // at most one digest every 2 hours

// "2 Marketing, 1 Sales, 1 failed post"
export function digestSummary(rows: DigestRow[]): string {
  const by = new Map<string, number>();
  let failed = 0;
  for (const r of rows) {
    if (r.kind === "failed") { failed++; continue; }
    by.set(r.division, (by.get(r.division) ?? 0) + 1);
  }
  const parts = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => `${n} ${d}`);
  if (failed) parts.push(`${failed} failed post${failed > 1 ? "s" : ""}`);
  return parts.join(", ") || "nothing";
}

// The set of waiting items, as one short fingerprint: a digest is sent only when this set changes.
export const digestKey = (rows: DigestRow[]) =>
  crypto.createHash("sha256").update(rows.map((r) => r.id).sort().join(",")).digest("hex").slice(0, 16);

export function shouldSend(rows: DigestRow[], last: { code: string; created_at: string } | null, now = Date.now()):
  { send: boolean; why: string } {
  if (!rows.length) return { send: false, why: "Nothing waiting" };
  if (last && last.code === digestKey(rows)) return { send: false, why: "Already told about these items" };
  if (last && now - new Date(last.created_at).getTime() < DIGEST_MIN_GAP_MIN * 60_000) return { send: false, why: "Last digest was under 2 hours ago" };
  return { send: true, why: "New items waiting" };
}

// Template "approvals_waiting" (Utility): body {{1}} = count, {{2}} = summary; one URL button to the Pending page.
export function digestTemplate(c: WaCfg, rows: DigestRow[], name = "approvals_waiting") {
  const approvals = rows.filter((r) => r.kind !== "failed").length;
  return {
    type: "template",
    template: {
      name, language: { code: c.lang },
      components: [
        { type: "body", parameters: [{ type: "text", text: String(approvals) }, { type: "text", text: digestSummary(rows).slice(0, 200) }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "pending" }] },
      ],
    },
  };
}
