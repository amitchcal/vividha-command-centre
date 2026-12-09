// Small shared pieces for Command Centre pages.
import { STATUS_LABEL } from "@/lib/content";

export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (!ok && !err) return null;
  return <p className={`flash ${err ? "flash-err" : "flash-ok"}`}>{err || ok}</p>;
}

export function StatusPill({ status }: { status: string }) {
  return <span className={`st st-${status}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function Title({ eyebrow, title, em, sub }: { eyebrow: string; title: string; em?: string; sub?: string }) {
  return (
    <div className="titleblock">
      <div className="eyebrow">{eyebrow}</div>
      <h1>{title} {em && <em>{em}</em>}</h1>
      {sub && <p className="muted">{sub}</p>}
    </div>
  );
}

export const ist = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "–";

// ISO -> value for <input type="datetime-local"> in IST.
export const istInput = (iso: string | null | undefined) =>
  iso ? new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 16) : "";

export function pillarNames(p: unknown): string[] {
  if (!Array.isArray(p)) return [];
  return p.map((x) => (typeof x === "string" ? x : x && typeof x === "object" && "name" in x ? String((x as { name: unknown }).name) : "")).filter(Boolean);
}
