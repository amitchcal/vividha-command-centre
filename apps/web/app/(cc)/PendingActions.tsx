"use client";
// Pending actions table (US-22): approve or reject in place, with a 10-second undo before anything happens.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { quickDecide } from "./actions";
import type { PendingRow } from "@/lib/pending";

const UNDO_SECONDS = 10;

const istTime = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
function age(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
}
// Say what Approve will do, as the Telegram card does.
const approveLabel = (r: PendingRow) =>
  r.channel === "email" && (r.type === "outreach_email" || r.type === "reply") ? "Approve & send"
  : r.channel === "email" && r.type === "newsletter" ? "Approve → Brevo" : "Approve";

export default function PendingActions({ rows, compact = false }: { rows: PendingRow[]; compact?: boolean }) {
  if (!rows.length) return <p className="muted small">Nothing waiting. Drafts from every division and unit appear here for your decision.</p>;
  return (
    <div className="tbl-wrap">
      <table className={`tbl pending ${compact ? "compact" : ""}`}>
        <thead><tr>
          {compact ? <><th>Item</th><th></th></>
            : <><th>Division</th><th>Unit</th><th>Item</th><th>Agent</th><th>Requested</th><th>Age</th><th></th></>}
        </tr></thead>
        <tbody>{rows.map((r) => <Row key={r.id} r={r} compact={compact} />)}</tbody>
      </table>
    </div>
  );
}

function Row({ r, compact }: { r: PendingRow; compact: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "reason" | "countdown" | "working" | "done">("idle");
  const [decision, setDecision] = useState<"approved" | "rejected">("approved");
  const [reason, setReason] = useState("");
  const [left, setLeft] = useState(UNDO_SECONDS);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  function start(d: "approved" | "rejected") {
    setDecision(d); setLeft(UNDO_SECONDS); setMode("countdown");
    timer.current = setInterval(() => setLeft((n) => n - 1), 1000);
  }
  function undo() { if (timer.current) clearInterval(timer.current); setMode("idle"); }

  useEffect(() => {
    if (mode !== "countdown" || left > 0) return;
    if (timer.current) clearInterval(timer.current);
    setMode("working");
    quickDecide(r.id, decision, reason).then((res) => {
      setMsg({ ok: res.ok, text: res.msg }); setMode("done");
      setTimeout(() => router.refresh(), 2500);
    });
  }, [left, mode, decision, reason, r.id, router]);

  return (
    <tr className={mode === "done" ? "row-done" : ""}>
      {!compact && <td className="small">{r.division}</td>}
      {!compact && <td className="small">{r.brand}</td>}
      <td className="item">
        <a href={r.href ?? `/api/open/${r.id}`}>{r.preview}</a>
        <div className="muted small">{compact ? `${r.brand} · ${r.division} · ${r.what} · waiting ${age(r.requested_at)}` : r.what}</div>
        {r.kind === "failed" && r.error && <div className="err small">{r.error.slice(0, 140)}</div>}
      </td>
      {!compact && <td className="small muted">{r.agent}</td>}
      {!compact && <td className="small muted nowrap">{istTime(r.requested_at)}</td>}
      {!compact && <td className="small nowrap">{age(r.requested_at)}</td>}
      <td className="act">
        {r.kind === "sales" ? <a className="btn small-btn primary" href={r.href}>Review draft</a>
          : r.kind === "week" ? <a className="btn small-btn primary" href={r.href}>Review week</a>
          : r.review ? <a className="btn small-btn primary" href={r.href}>Review email</a>
          : r.kind === "failed" ? <a className="btn small-btn" href={`/api/open/${r.id}`}>Open to retry</a>
          : mode === "idle" ? (
            <div className="act-btns">
              <button className="btn small-btn primary" onClick={() => start("approved")}>{approveLabel(r)}</button>
              <button className="btn small-btn" onClick={() => setMode("reason")}>Reject</button>
            </div>
          ) : mode === "reason" ? (
            <div className="act-btns">
              <input className="reason" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
              <button className="btn small-btn" onClick={() => start("rejected")}>Reject</button>
              <button className="btn small-btn ghost" onClick={() => setMode("idle")}>Cancel</button>
            </div>
          ) : mode === "countdown" ? (
            <div className="act-btns">
              <span className="small">{decision === "approved" ? "Approving" : "Rejecting"} in {left}s</span>
              <button className="btn small-btn" onClick={undo}>Undo</button>
            </div>
          ) : mode === "working" ? <span className="small muted">Saving…</span>
          : <span className={`small ${msg?.ok ? "ok-text" : "err"}`}>{msg?.text}</span>}
      </td>
    </tr>
  );
}
