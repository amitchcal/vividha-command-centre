"use client";
// Marks an internal report as read (recorded as approved, so the Telegram card and history agree).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { markRead } from "../actions";

export default function MarkRead({ id }: { id: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "err">("idle");
  return state === "err" ? <span className="err small">Could not save</span> : (
    <button className="btn small-btn" disabled={state === "saving"} onClick={async () => {
      setState("saving");
      const r = await markRead(id);
      if (!r.ok) return setState("err");
      router.refresh();
    }}>{state === "saving" ? "Saving…" : "Mark as read"}</button>
  );
}
