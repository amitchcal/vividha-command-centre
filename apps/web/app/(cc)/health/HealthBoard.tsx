"use client";
// Polls /api/health every 30 s and on demand.
import { useCallback, useEffect, useState } from "react";

type Check = { id: string; label: string; status: "ok" | "warn" | "down" | "off"; note: string; ms?: number; phase: number };
type Health = { overall: Check["status"]; checks?: Check[]; at: string };

const LABEL = { ok: "Green", warn: "Pending", down: "Down", off: "Not set" } as const;

export default function HealthBoard() {
  const [h, setH] = useState<Health | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try { setH(await (await fetch("/api/health", { cache: "no-store" })).json()); }
    catch { setH({ overall: "down", at: new Date().toISOString(), checks: [] }); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, [load]);

  return (
    <section className="card">
      <div className="row between">
        <h2 style={{ margin: 0 }}>Services {h && <span className={`pill big s-${h.overall}`}>{h.overall === "ok" ? "All green" : LABEL[h.overall]}</span>}</h2>
        <button className="btn" onClick={load} disabled={busy}>{busy ? "Checking…" : "Re-check"}</button>
      </div>
      <table className="tbl">
        <thead><tr><th>Service</th><th>Status</th><th>Detail</th><th>Response</th></tr></thead>
        <tbody>
          {(h?.checks ?? []).map((c) => (
            <tr key={c.id}>
              <td>{c.label}</td>
              <td><span className={`dot s-${c.status}`} />{LABEL[c.status]}</td>
              <td className="muted small">{c.note}</td>
              <td className="muted small">{c.ms != null ? `${c.ms} ms` : ""}</td>
            </tr>
          ))}
          {!h && <tr><td colSpan={4} className="muted">Checking…</td></tr>}
        </tbody>
      </table>
      {h && <p className="muted small">Last checked {new Date(h.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} IST</p>}
    </section>
  );
}
