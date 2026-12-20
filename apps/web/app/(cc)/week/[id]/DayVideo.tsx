"use client";
// P3-04: upload the day's finished video once; it is attached to that day's YouTube, Instagram, Facebook and LinkedIn items.
import { useState, useTransition } from "react";
import Uploader from "../../Uploader";
import { attachDayVideo } from "../../actions";

export default function DayVideo({ plan, day, current }: { plan: string; day: number; current: string | null }) {
  const [url, setUrl] = useState(current);
  const [open, setOpen] = useState(!current);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  return (
    <div className="day-video">
      {url && (
        // Watch the video here before approving the day.
        <video src={url} controls preload="metadata" playsInline className="day-video-player" />
      )}
      {url && (
        <p className="small">
          Video for this day: <a href={url} target="_blank">open</a>
          {" · "}<button type="button" className="btn ghost small-btn" onClick={() => setOpen((o) => !o)}>{open ? "Keep this video" : "Replace video"}</button>
        </p>
      )}
      {open && (
        <>
          <p className="small muted">Upload the finished vertical video (MP4, 9:16, under 90 seconds). It is used for every channel this day.</p>
          <Uploader onDone={(d) => {
            if (d.kind !== "video") { setMsg("That was not a video file."); return; }
            start(async () => {
              const r = await attachDayVideo({ plan, day, url: d.url });
              if (r.ok) { setUrl(d.url); setOpen(false); setMsg(`Attached to ${r.count} posts. Watch it, then approve the day.`); } else setMsg(r.error ?? "Could not attach the video.");
            });
          }} />
        </>
      )}
      {(msg || pending) && <p className="small muted">{pending ? "Attaching…" : msg}</p>}
    </div>
  );
}
