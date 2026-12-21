// Division overview: what this division does, its agents, its open work, and what is planned next. US-21.
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { DIVISION_STATUS, listDivisions } from "@/lib/divisions";
import { StatusPill, Title, ist } from "../../ui";

// Shortcuts into existing pages for divisions that already have them.
const SHORTCUTS: Record<string, [string, string][]> = {
  marketing: [["/content", "Content"], ["/content/new", "New post"], ["/media", "Media"], ["/channels", "Channels"]],
  sales: [["/sales", "Pipeline"], ["/sales/finder", "Find prospects"], ["/sales/import", "Import CSV"], ["/sales/optout", "Do not contact"]],
};

export default async function DivisionPage({ params }: { params: Promise<{ division: string }> }) {
  const { division } = await params;
  const divisions = await listDivisions();
  const d = divisions.find((x) => x.id === division);
  if (!d) notFound();
  const brand = await currentBrand();

  const { data: agents } = await db().from("agents").select("id,name,does,enabled,webhook_path").eq("division_id", d.id).order("id");
  const ids = (agents ?? []).map((a) => a.id);
  const { data: items } = ids.length
    ? await db().from("content_items").select("id,title,body,channel,type,status,updated_at,agent_id").eq("brand_id", brand).in("agent_id", ids)
      .order("updated_at", { ascending: false }).limit(10)
    : { data: [] as { id: string; title: string | null; body: string | null; channel: string; type: string; status: string; updated_at: string; agent_id: string }[] };

  return (
    <>
      <Title eyebrow={`Division · ${DIVISION_STATUS[d.status]}`} title={d.name} sub={d.summary} />

      {SHORTCUTS[d.id] && (
        <div className="chips">{SHORTCUTS[d.id].map(([href, label]) => <Link key={href} href={href} className="chip">{label}</Link>)}</div>
      )}

      <div className="grid" style={{ marginTop: 18 }}>
        <div className="col-left">
          <section className="card">
            <h2>Agents in {d.name}</h2>
            {agents?.length ? (
              <table className="tbl"><tbody>
                {agents.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.id}</strong><div>{a.name}</div></td>
                    <td className="muted small">{a.does}</td>
                    <td>{a.webhook_path === "ag-run" && a.enabled
                      ? <Link className="btn small-btn" href={`/agents?agent=${a.id}`}>Run</Link>
                      : <span className="muted small">{a.enabled ? "Runs on its own" : "Off"}</span>}</td>
                  </tr>
                ))}
              </tbody></table>
            ) : <p className="muted small">No agents yet. This division is on the roadmap below.</p>}
          </section>

          <section className="card">
            <h2>Latest work</h2>
            {items?.length ? (
              <table className="tbl"><tbody>
                {items.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/content/${i.id}`}>{(i.title || i.body || "(untitled)").slice(0, 70)}</Link><div className="muted small">{i.agent_id} · {i.channel} · {i.type}</div></td>
                    <td className="muted small">{ist(i.updated_at)}</td>
                    <td><StatusPill status={i.status} type={i.type} /></td>
                  </tr>
                ))}
              </tbody></table>
            ) : <p className="muted small">Nothing yet for this unit.</p>}
          </section>
        </div>

        <div className="col-right">
          <section className="card">
            <h2>{d.status === "planned" ? "Planned capabilities" : "Next to build"}</h2>
            <ul className="plan">{d.planned.map((p) => <li key={p}>{p}</li>)}</ul>
            {d.status === "planned" && <p className="muted small">This division is a placeholder. Build order: Marketing, Sales, Support, then Operations.</p>}
          </section>
          <section className="card">
            <h2>All divisions</h2>
            <div className="div-list">
              {divisions.map((x) => (
                <Link key={x.id} href={`/d/${x.id}`} className={`div-chip ${x.id === d.id ? "on" : ""}`}>
                  {x.name}<span className={`tag t-${x.status}`}>{DIVISION_STATUS[x.status]}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
