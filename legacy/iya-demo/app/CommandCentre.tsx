"use client";
import Brand from "./Brand";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Msg = { id: number; from_agent: string; to_agent: string; content: Record<string, any>; created_at: string };
type Order = { id: string; agent: string; workflow: string; command: string; depends_on: string | null; status: string; result: Record<string, any> | null };
type Lead = { id: number; name: string; email_masked: string; mail_status: string; consent: string; source: string; created_at: string };
type Mission = { id: string; instruction: string; status: string; brief?: Record<string, any>; final_report?: string; created_at: string };
type State = {
  mission: Mission | null; messages: Msg[]; orders: Order[]; leads: Lead[];
  missions: Mission[]; links: { sheet: string; youtube: string };
  config: { n8n: boolean; claude: boolean; secret: boolean; brain?: string };
};

const NAMES: Record<string, string> = {
  Amit: "Amit", "O-01": "Chief of Staff", "O-03": "CMO",
  "DM-04": "Content Writer", "DM-05": "Video Producer", "DM-06": "Publisher",
};
const AGENT_INFO: Record<string, { wf: string; does: string }> = {
  "DM-04": { wf: "Mission 4 · n8n", does: "7 posts → Content sheet" },
  "DM-05": { wf: "Mission 5 · n8n", does: "Google Flow prompt pack" },
  "DM-06": { wf: "Mission 6 · n8n", does: "Ready video → YouTube" },
};
const SAMPLES = [
  "Create this week's content on 'AI for project managers: save 5 hours a week', make one 30-second faceless video and publish the ready video to YouTube.",
  "Write a week of posts on 'affiliate marketing for salaried professionals'.",
  "Publish the ready video to our YouTube channel.",
];

const when = (s: string) => new Date(s).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default function CommandCentre() {
  const [state, setState] = useState<State | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replay, setReplay] = useState<{ on: boolean; shown: number; data: State | null }>({ on: false, shown: 0, data: null });
  const timeline = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (r.status === 401) { location.href = "/login"; return; }
    if (r.ok) setState(await r.json());
  }, []);

  useEffect(() => { load(); const t = setInterval(load, 2000); return () => clearInterval(t); }, [load]);

  // Replay: reveal a finished mission's messages one by one. No webhooks are called.
  useEffect(() => {
    if (!replay.on || !replay.data) return;
    if (replay.shown >= replay.data.messages.length) return;
    const t = setTimeout(() => setReplay((r) => ({ ...r, shown: r.shown + 1 })), 1600);
    return () => clearTimeout(t);
  }, [replay]);

  async function startReplay() {
    const done = state?.missions.find((m) => m.status === "done") || state?.missions.find((m) => m.status === "failed");
    if (!done) { setError("No finished mission to replay yet. Run one live first."); return; }
    const r = await fetch(`/api/state?mission=${done.id}`, { cache: "no-store" });
    setReplay({ on: true, shown: 0, data: await r.json() });
  }

  async function send(instruction: string) {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/instruct", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instruction }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not send.");
      setText(""); setReplay({ on: false, shown: 0, data: null }); await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  // What is on screen: live state, or the replayed slice.
  const view = useMemo(() => {
    if (!replay.on || !replay.data) return state;
    const msgs = replay.data.messages.slice(0, replay.shown);
    const orders = replay.data.orders.map((o) => {
      const res = msgs.find((m) => m.from_agent === o.agent && m.content.kind === "result");
      const ordered = msgs.some((m) => m.to_agent === o.agent && m.content.kind === "order");
      return { ...o, status: res ? res.content.status : ordered ? (o.depends_on && !msgs.some((m) => m.from_agent === o.depends_on && m.content.kind === "result") ? "waiting" : "working") : "idle", result: res ? res.content : null };
    });
    const reported = msgs.some((m) => m.content.kind === "report");
    return { ...replay.data, messages: msgs, orders, mission: replay.data.mission && { ...replay.data.mission, status: reported ? replay.data.mission.status : "running" } };
  }, [state, replay]);

  useEffect(() => { timeline.current?.scrollTo({ top: timeline.current.scrollHeight, behavior: "smooth" }); }, [view?.messages.length]);

  const orderOf = (a: string) => view?.orders.find((o) => o.agent === a);
  const missionStatus = view?.mission?.status;
  const active = (id: string) => {
    if (!view?.mission) return false;
    const last = view.messages[view.messages.length - 1];
    if (missionStatus === "planning") return id === "O-01";
    return last ? last.to_agent === id && !["done", "failed"].includes(missionStatus || "") : false;
  };
  const allLinks = (view?.orders || []).flatMap((o) => (o.result?.links as string[]) || []).filter(Boolean);

  return (
    <div className="shell">
      <header className="top">
        <Brand sub="Marketing Command Centre" />
        <div className="top-right">
          <a className="btn" href="/hub">Hub (4 workflows)</a>
          {replay.on && <span className="badge replay">Replay</span>}
          <span className={"pill " + (!state ? "" : state.config.claude ? "ok" : "warn")}>Brain: {state?.config.brain || "…"}</span>
          <span className={"pill " + (!state ? "" : state.config.n8n ? "ok" : "warn")}>n8n {!state ? "…" : state.config.n8n ? "linked" : "not set"}</span>
          {replay.on
            ? <button className="btn" onClick={() => setReplay({ on: false, shown: 0, data: null })}>Back to live</button>
            : <button className="btn" onClick={startReplay}>Replay last run</button>}
          <form action="/api/logout" method="POST"><button className="btn ghost">Sign out</button></form>
        </div>
      </header>

      <div className="titleblock">
        <div className="eyebrow">AI Chief of Staff · CMO · 3 marketing agents</div>
        <h1>One instruction. <em>Three agents.</em></h1>
      </div>

      <div className="grid">
        <section className="col-left">
          <div className="card">
            <h2>Brief your Chief of Staff</h2>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3}
              placeholder="e.g. Create this week's content on 'AI for project managers', make one faceless video and publish the ready video."
              disabled={busy || replay.on} />
            <div className="chips">
              {SAMPLES.map((s, i) => <button key={i} className="chip" onClick={() => setText(s)} disabled={busy || replay.on}>Sample {i + 1}</button>)}
            </div>
            <div className="row">
              <button className="btn primary" disabled={busy || !text.trim() || replay.on} onClick={() => send(text)}>{busy ? "Sending…" : "Send to Chief of Staff"}</button>
              {error && <span className="err">{error}</span>}
            </div>
          </div>

          <div className="card timeline-card">
            <div className="row between">
              <h2>Conversation</h2>
              {view?.mission && <span className={"status s-" + missionStatus}>{label(missionStatus)}</span>}
            </div>
            <div className="timeline" ref={timeline}>
              {!view?.messages.length && <p className="muted">No mission yet. Send an instruction, or replay the last run.</p>}
              {view?.messages.map((m) => <Message key={m.id} m={m} />)}
              {missionStatus === "planning" && <p className="thinking">Chief of Staff is writing the brief…</p>}
            </div>
          </div>
        </section>

        <section className="col-right">
          <div className="card">
            <h2>Chain of command</h2>
            <div className="org">
              <Node id="Amit" sub="Founder" active={active("Amit")} />
              <div className="vline" />
              <Node id="O-01" sub="O-01 · plans and reports" active={active("O-01")} accent />
              <div className="vline" />
              <Node id="O-03" sub="O-03 · splits and assigns" active={active("O-03")} />
              <div className="vline" />
              <div className="agents">
                {["DM-04", "DM-05", "DM-06"].map((a) => {
                  const o = orderOf(a);
                  return (
                    <div key={a} className={"agent st-" + (o?.status || "idle")}>
                      <div className="agent-head"><strong>{NAMES[a]}</strong><span className="st">{o ? label(o.status) : "Idle"}</span></div>
                      <div className="muted small">{a} · {AGENT_INFO[a].wf}</div>
                      <div className="small">{AGENT_INFO[a].does}</div>
                      {o && <code className="cmd">{o.command}</code>}
                      {o?.depends_on && o.status === "waiting" && <div className="small muted">Waits for {NAMES[o.depends_on]}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="card">
            <h2>Results</h2>
            <ul className="links">
              {view?.links.sheet && <li><a href={view.links.sheet} target="_blank" rel="noreferrer">Google Sheet (Content, Videos, Publish, Leads)</a></li>}
              {allLinks.map((l) => <li key={l}><a href={l} target="_blank" rel="noreferrer">{l}</a></li>)}
              {view?.links.youtube && <li><a href={view.links.youtube} target="_blank" rel="noreferrer">YouTube Studio</a></li>}
            </ul>
          </div>

          <div className="card">
            <h2>Leads from affiqube.com</h2>
            <table className="leads">
              <thead><tr><th>Time</th><th>Name</th><th>E-mail</th><th>Checklist mail</th><th>Opt-in</th></tr></thead>
              <tbody>
                {!view?.leads.length && <tr><td colSpan={5} className="muted">No leads yet. Submit the form on affiqube.com.</td></tr>}
                {view?.leads.map((l) => (
                  <tr key={l.id}><td>{when(l.created_at)}</td><td>{l.name}</td><td>{l.email_masked}</td>
                    <td><span className={"tag " + (l.mail_status === "Sent" ? "good" : l.mail_status?.startsWith("Fail") ? "bad" : "")}>{l.mail_status}</span></td><td>{l.consent}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function label(s?: string) {
  return ({ planning: "Planning", running: "Working", reporting: "Reporting", done: "Done", failed: "Finished with issues", needs_input: "Needs your input", waiting: "Waiting", working: "Working", idle: "Idle" } as Record<string, string>)[s || ""] || s || "";
}

function Node({ id, sub, active, accent }: { id: string; sub: string; active: boolean; accent?: boolean }) {
  return <div className={"node" + (active ? " active" : "") + (accent ? " accent" : "")}><strong>{NAMES[id]}</strong><span className="small muted">{sub}</span></div>;
}

function Message({ m }: { m: Msg }) {
  const c = m.content;
  return (
    <div className={"msg k-" + (c.kind || "text")}>
      <div className="msg-head">
        <span className="who">{NAMES[m.from_agent] || m.from_agent}</span><span className="arrow">→</span>
        <span className="who">{NAMES[m.to_agent] || m.to_agent}</span>
        {c.fallback && <span className="tag">rule-based</span>}
        <span className="time">{when(m.created_at)}</span>
      </div>
      {c.kind === "brief" && c.brief ? (
        <div className="brief">
          <p><b>Goal:</b> {c.brief.goal}</p>
          <p><b>Topic:</b> {c.brief.topic}</p>
          {c.brief.deliverables?.length > 0 && <><b>Deliverables</b><ul>{c.brief.deliverables.map((d: string, i: number) => <li key={i}>{d}</li>)}</ul></>}
          {c.brief.success_criteria?.length > 0 && <><b>Done when</b><ul>{c.brief.success_criteria.map((d: string, i: number) => <li key={i}>{d}</li>)}</ul></>}
        </div>
      ) : c.kind === "order" ? (
        <p>Work order: <code>{c.command}</code>{c.reason && <span className="muted"> — {c.reason}</span>}</p>
      ) : c.kind === "result" ? (
        <div>
          <span className={"tag " + (c.status === "done" ? "good" : "bad")}>{c.status === "done" ? "Done" : "Failed"}</span>
          <p className="pre">{c.summary}</p>
          {(c.links || []).map((l: string) => <a key={l} href={l} target="_blank" rel="noreferrer" className="small">{l}</a>)}
        </div>
      ) : c.kind === "report" ? (
        <div className="report"><p>{c.text}</p>{c.follow_up && <p className="muted">Next: {c.follow_up}</p>}</div>
      ) : (
        <p className={c.kind === "question" ? "question" : ""}>{c.text}</p>
      )}
    </div>
  );
}
