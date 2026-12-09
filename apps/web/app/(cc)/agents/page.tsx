// The 11 agents: what each does, its n8n webhook, build state, last run, on/off.
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { cfg } from "@/lib/config";
import { toggleAgent } from "../actions";
import { Flash, Title, ist } from "../ui";

// Agents whose n8n workflow is built and tested. Others are planned (phases 1–4).
const BUILT = new Set(["AG-05", "AG-06"]);

export default async function AgentsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const brand = await currentBrand();
  const [agents, runs] = await Promise.all([
    db().from("agents").select("*").order("id"),
    db().from("agent_runs").select("agent_id,status,started_at,error").eq("brand_id", brand).order("started_at", { ascending: false }).limit(300),
  ]);
  const last = (id: string) => (runs.data ?? []).find((r) => r.agent_id === id);
  return (
    <>
      <Title eyebrow="Agents" title="AI marketing" em="team" sub="Switching an agent off stops the Command Centre from sending it work." />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="card">
        <table className="tbl">
          <thead><tr><th>Agent</th><th>Does</th><th>Workflow</th><th>Build</th><th>Last run</th><th></th></tr></thead>
          <tbody>
            {(agents.data ?? []).map((a) => {
              const r = last(a.id);
              return (
                <tr key={a.id}>
                  <td><strong>{a.id}</strong><div>{a.name}</div></td>
                  <td className="muted small">{a.does}</td>
                  <td><code>{a.workflow}</code><div className="muted small">{cfg.n8nBaseUrl ? `/webhook/${a.webhook_path}` : "n8n not connected"}</div></td>
                  <td>{BUILT.has(a.id) ? <span className="pill ok">Built</span> : <span className="pill">Planned</span>}</td>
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
