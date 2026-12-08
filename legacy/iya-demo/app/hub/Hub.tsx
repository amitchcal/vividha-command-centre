"use client";
import Brand from "../Brand";
import { useCallback, useEffect, useState } from "react";

type Order = { id: string; agent: string; command: string; status: string; result: { summary?: string; links?: string[] } | null; created_at: string; finished_at: string | null };
type Lead = { id: number; name: string; email_masked: string; mail_status: string; created_at: string };
type HubState = { latest: Record<string, Order | null>; leads: Lead[]; links: { sheet: string; youtube: string } };

const FORM_URL = "https://affiqube.vercel.app";
const t = (s?: string | null) => (s ? new Date(s).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const label: Record<string, string> = { waiting: "Queued", working: "Running…", done: "Done", failed: "Failed" };

export default function Hub() {
  const [s, setS] = useState<HubState | null>(null);
  const [topic, setTopic] = useState("AI for project managers: save 5 hours a week");
  const [seconds, setSeconds] = useState("30");
  const [msg, setMsg] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const r = await fetch("/api/hub-state", { cache: "no-store" });
    if (r.status === 401) { location.href = "/login"; return; }
    if (r.ok) setS(await r.json());
  }, []);
  useEffect(() => { load(); const i = setInterval(load, 3000); return () => clearInterval(i); }, [load]);

  async function run(agent: string, extra: Record<string, string> = {}) {
    setMsg((m) => ({ ...m, [agent]: "Starting…" }));
    const r = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ agent, ...extra }) });
    const j = await r.json();
    setMsg((m) => ({ ...m, [agent]: r.ok ? `Sent: ${j.command}` : j.error }));
    load();
  }

  const Result = ({ agent }: { agent: string }) => {
    const o = s?.latest[agent];
    if (!o) return <p className="muted small">Not run yet.</p>;
    return (
      <div className="result">
        <div className="row between"><span className={"tag " + (o.status === "done" ? "good" : o.status === "failed" ? "bad" : "")}>{label[o.status] || o.status}</span><span className="muted small">{t(o.created_at)}</span></div>
        <code className="cmd">{o.command}</code>
        {o.result?.summary && <p className="pre small">{o.result.summary}</p>}
        {(o.result?.links || []).filter(Boolean).map((l) => <a key={l} href={l} target="_blank" rel="noreferrer" className="small">{l}</a>)}
      </div>
    );
  };
  const busy = (a: string) => ["waiting", "working"].includes(s?.latest[a]?.status || "");

  return (
    <div className="shell">
      <header className="top">
        <Brand sub="Marketing Automation Hub" />
        <div className="top-right">
          <a className="btn" href="/">Command Centre →</a>
          <form action="/api/logout" method="POST"><button className="btn ghost">Sign out</button></form>
        </div>
      </header>
      <div className="titleblock">
        <div className="eyebrow">AccelPro Digital Marketing Academy · IYA Buildathon demo</div>
        <h1>Four workflows, <em>one click each.</em></h1>
        <p className="muted">Each card starts a real n8n workflow and shows its result here. Open the <a href="/">Command Centre</a> to watch the Chief of Staff and CMO assign the same work to the agents.</p>
      </div>

      <div className="hub-grid">
        <div className="card">
          <div className="row between"><span className="eyebrow">Mission 3 · Lead capture</span><span className="num">01</span></div>
          <h2>Enquiry form → Sheet + PDF e-mail</h2>
          <p className="small">Fill the form on affiqube.com. n8n saves the lead in Google Sheets and e-mails the checklist PDF.</p>
          <a className="btn primary" href={FORM_URL} target="_blank" rel="noreferrer">Open the enquiry form</a>
          <h3 className="small" style={{ marginTop: 14 }}>Latest leads</h3>
          {!s?.leads.length && <p className="muted small">No leads yet.</p>}
          <ul className="plain">
            {s?.leads.map((l) => <li key={l.id} className="small">{t(l.created_at)} · {l.name} · {l.email_masked} · <span className={"tag " + (l.mail_status === "Sent" ? "good" : "bad")}>{l.mail_status}</span></li>)}
          </ul>
        </div>

        <div className="card">
          <div className="row between"><span className="eyebrow">Mission 4 · Content Writer (DM-04)</span><span className="num">02</span></div>
          <h2>Topic → 7 posts in the Content sheet</h2>
          <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topic" />
          <div className="row"><button className="btn primary" disabled={busy("DM-04")} onClick={() => run("DM-04", { topic })}>Run Mission 4</button><span className="small muted">{msg["DM-04"]}</span></div>
          <Result agent="DM-04" />
        </div>

        <div className="card">
          <div className="row between"><span className="eyebrow">Mission 5 · Video Producer (DM-05)</span><span className="num">03</span></div>
          <h2>Newest post → Google Flow prompt pack</h2>
          <label className="small">Video length (seconds) <input value={seconds} onChange={(e) => setSeconds(e.target.value)} style={{ width: 90 }} /></label>
          <div className="row"><button className="btn primary" disabled={busy("DM-05")} onClick={() => run("DM-05", { seconds })}>Run Mission 5</button><span className="small muted">{msg["DM-05"]}</span></div>
          <Result agent="DM-05" />
        </div>

        <div className="card">
          <div className="row between"><span className="eyebrow">Mission 6 · Publisher (DM-06)</span><span className="num">04</span></div>
          <h2>Ready video in Drive → YouTube (private)</h2>
          <p className="small">Publishes the oldest row marked Ready in the Publish tab, with the AI label.</p>
          <div className="row"><button className="btn primary" disabled={busy("DM-06")} onClick={() => run("DM-06")}>Run Mission 6</button><span className="small muted">{msg["DM-06"]}</span></div>
          <Result agent="DM-06" />
        </div>
      </div>

      <p className="small muted foot">
        {s?.links.sheet && <><a href={s.links.sheet} target="_blank" rel="noreferrer">Google Sheet</a> · </>}
        <a href={s?.links.youtube || "https://studio.youtube.com"} target="_blank" rel="noreferrer">YouTube Studio</a>
      </p>
    </div>
  );
}
