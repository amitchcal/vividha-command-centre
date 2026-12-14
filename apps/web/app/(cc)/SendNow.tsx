"use client";
// "Send now" for a scheduled job (US-27): runs it at once for the open unit; the schedule itself is unchanged.
import { useState } from "react";
import { sendNow } from "./actions";

export type Job = "weekly_report" | "competitor_brief";

export default function SendNow({ job, label, unit }: { job: Job; label: string; unit: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "err">("idle");
  const [note, setNote] = useState("");
  return (
    <span className="send-now">
      <button className="btn small-btn" disabled={state === "sending"} onClick={async () => {
        setState("sending");
        const r = await sendNow(job);
        setNote(r.note);
        setState(r.ok ? "sent" : "err");
      }}>{state === "sending" ? "Sending…" : label}</button>
      {state === "sent" && <span className="ok-text small">Started for {unit}. The card reaches Telegram and this page in 1–2 minutes.</span>}
      {state === "err" && <span className="err small">{note}</span>}
    </span>
  );
}
