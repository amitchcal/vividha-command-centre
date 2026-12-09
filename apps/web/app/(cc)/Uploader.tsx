"use client";
// Uploads files straight to Supabase Storage with a signed URL, then records them. Optional onDone gets the public URL.
import { useState } from "react";
import { registerMedia } from "./actions";

type Done = { url: string; kind: string; name: string };

export default function Uploader({ onDone }: { onDone?: (d: Done) => void }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done[]>([]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        setMsg(`Uploading ${file.name}…`);
        const r = await fetch("/api/upload-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file.name, type: file.type, size: file.size }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        const put = await fetch(j.signedUrl, { method: "PUT", headers: { "content-type": file.type, apikey: j.apikey, "x-upsert": "false" }, body: file });
        if (!put.ok) throw new Error(`Storage refused the upload: HTTP ${put.status} ${await put.text()}`);
        const m = await registerMedia({ path: j.path, mime: file.type, bytes: file.size });
        const d = { ...m, name: file.name };
        setDone((x) => [d, ...x]);
        onDone?.(d);
      }
      setMsg("Uploaded.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="uploader">
      <label className="drop">
        <input type="file" multiple accept="image/jpeg,image/png,video/mp4,video/quicktime" disabled={busy} onChange={(e) => upload(e.target.files)} />
        <span>{busy ? "Uploading…" : "Choose files (JPG, PNG, MP4, MOV, up to 500 MB)"}</span>
      </label>
      {msg && <p className="muted small">{msg}</p>}
      {!onDone && done.map((d) => (
        <div key={d.url} className="row small"><span className="pill">{d.kind}</span><a href={d.url} target="_blank">{d.name}</a>
          <button type="button" className="btn ghost" onClick={() => navigator.clipboard.writeText(d.url)}>Copy link</button></div>
      ))}
    </div>
  );
}
