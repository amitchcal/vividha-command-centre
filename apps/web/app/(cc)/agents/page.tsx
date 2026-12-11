// The agents: what each does, its n8n webhook, build state, last run, on/off; plus "Run an agent". US-01.
import { gate } from "@/lib/gate";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { cfg } from "@/lib/config";
import { listDivisions } from "@/lib/divisions";
import { runAgent, toggleAgent } from "../actions";
import { Flash, Title, ist } from "../ui";

// Built: publishers with their own workflow, and every writer served by the Agent Runner (wf_agent_runner).
const BUILT = new Set(["AG-05", "AG-06"]);
const built = (a: { id: string; webhook_path: string }) => BUILT.has(a.id) || a.webhook_path === "ag-run";

export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; agent?: string }> }) {
  const off = await gate("agents");
  if (off) return off;
  const sp = await searchParams;
  const brand = await currentBrand();
  const [agents, runs, divisions] = await Promise.all([
    db().from("agents").select("*").order("id"),
    db().from("agent_runs").select("agent_id,status,started_at,error").eq("brand_id", brand).order("started_at", { ascending: false }).limit(300),
    listDivisions(),
  ]);
  // Group the team by division (Marketing first), then by agent id.
  const divName = Object.fromEntries(divisions.map((d) => [d.id, d.name]));
  const divSort = Object.fromEntries(divisions.map((d) => [d.id, d.sort]));
  const team = [...(agents.data ?? [])].sort((a, b) => (divSort[a.division_id] ?? 99) - (divSort[b.division_id] ?? 99) || a.id.localeCompare(b.id));
  const pick = /^AG-\d{2}$/.test(sp.agent ?? "") ? sp.agent : "AG-02";
  const last = (id: string) => (runs.data ?? []).find((r) => r.agent_id === id);
  return (
    <>
      <Title eyebrow="Agents" title="AI" em="team" sub="Switching an agent off stops the Command Centre from sending it work." />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="card">
        <h2>Run an agent</h2>
        <p className="muted small">Runs for the brand selected at the top. Drafts arrive in Content and on Telegram for your approval; nothing is published without it.</p>
        <form action={runAgent} className="form">
          <label>Agent
            <select name="agent" required defaultValue={pick}>
              {team.filter((a) => a.webhook_path === "ag-run" && a.enabled).map((a) => <option key={a.id} value={a.id}>{divName[a.division_id] ?? ""} · {a.id} · {a.name}</option>)}
            </select>
          </label>
          <label>Task<textarea name="task" rows={3} required placeholder="e.g. Three LinkedIn posts on using AI to prepare for a management review" /></label>
          <label>Extra input (optional, JSON or text)<textarea name="payload" rows={2} placeholder='{"channels":["linkedin","instagram"]}' /></label>
          <div className="row"><button className="btn primary">Run</button></div>
        </form>
      </section>
      <section className="card">
        <table className="tbl">
          <thead><tr><th>Division</th><th>Agent</th><th>Does</th><th>Workflow</th><th>Build</th><th>Last run</th><th></th></tr></thead>
          <tbody>
            {team.map((a) => {
              const r = last(a.id);
              return (
                <tr key={a.id}>
                  <td className="small">{divName[a.division_id] ?? a.division_id}</td>
                  <td><strong>{a.id}</strong><div>{a.name}</div></td>
                  <td className="muted small">{a.does}</td>
                  <td><code>{a.workflow}</code><div className="muted small">{cfg.n8nBaseUrl ? `/webhook/${a.webhook_path}` : "n8n not connected"}</div></td>
                  <td>{built(a) ? <span className="pill ok">Built</span> : <span className="pill">Planned</span>}</td>
                  <td className="small">{r ? <><span className={`dot s-${r.status === "success" ? "ok" : r.status === "error" ? "down" : "warn"}`} />{ist(r.started_at)}{r.error && <div className="err small">{r.error.slice(0, 80)}</div>}</> : <span className="muted">–</span>}</td>
                  <td>
                    <form action={toggleAgent}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="enabled" value={String(!a.enabled)} />
                      <button className={`btn ${a.enabled ? "" : "ghost"}`}>{a.enabled ? "On" : "Off"}</button></form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
