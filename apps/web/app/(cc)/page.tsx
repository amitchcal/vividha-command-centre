// CEO Home: pending actions across divisions, division status, what is going out, channel readiness, recent activity.
import Link from "next/link";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { cfg } from "@/lib/config";
import { StatusPill, Title, ist } from "./ui";
import { loadPending } from "@/lib/pending";
import { DIVISION_STATUS, listDivisions } from "@/lib/divisions";
import PendingActions from "./PendingActions";
import { auditLine } from "@/lib/activity";

type Item = { id: string; channel: string; type: string; title: string | null; body: string | null; status: string; scheduled_at: string | null; updated_at: string; last_error: string | null };

// Go-live order agreed with the CEO: Meta + Instagram, YouTube, LinkedIn, email.
const ROLLOUT = ["facebook", "instagram", "youtube", "linkedin", "linkedin_personal", "email"];

export default async function Home() {
  const brand = await currentBrand();
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const [items, channels, events, published7, pending, divisions, divAgents] = await Promise.all([
    db().from("content_items").select("id,channel,type,title,body,status,scheduled_at,updated_at,last_error").eq("brand_id", brand).order("updated_at", { ascending: false }).limit(200),
    db().from("channels").select("platform,status,account_ref,credential_name,daily_limit").eq("brand_id", brand),
    db().from("audit_log").select("id,actor,action,entity,entity_id,details,created_at").eq("brand_id", brand).order("created_at", { ascending: false }).limit(8),
    db().from("content_items").select("id", { count: "exact", head: true }).eq("brand_id", brand).eq("status", "published").neq("type", "newsletter").gte("published_at", since),   // Brevo drafts are not sent
    loadPending(200),
    listDivisions(),
    db().from("agents").select("division_id"),
  ]);
  const agentCount = (div: string) => (divAgents.data ?? []).filter((a) => a.division_id === div).length;
  const pendingBy = (name: string) => pending.filter((p) => p.division === name).length;
  const all = ((items.data ?? []) as Item[]).filter((i) => i.channel !== "internal");   // reports live on the Reports page
  const unitName = (await db().from("brands").select("name").eq("id", brand).maybeSingle()).data?.name ?? brand;
  const count = (st: string[]) => all.filter((i) => st.includes(i.status)).length;
  const ready = all.filter((i) => ["scheduled", "failed", "publishing"].includes(i.status)).slice(0, 6);
  const chans = channels.data ?? [];

  const kpis = [
    ["Needs approval", count(["needs_approval"]), "/content?status=needs_approval"],
    ["Ready to publish", count(["scheduled"]), "/content?status=scheduled"],
    ["Failed", count(["failed"]), "/content?status=failed"],
    ["Published, 7 days", published7.count ?? 0, "/content?status=published"],
  ] as const;

  return (
    <>
      <Title eyebrow="CEO Home" title="Vividha" em="Command Centre" sub="Every division and business unit in one place. Decide what is pending, then see what is going out." />
      {/* Approvals first: the CEO lands on what needs a decision, from every unit and division (CEO, 23 Dec). */}
      <section className={`card ${pending.length ? "pending-first" : ""}`}>
        <div className="row between">
          <h2>Waiting for your decision <span className="scope">all units · {pending.length}</span></h2>
          <Link href="/pending" className="btn">Open Pending</Link>
        </div>
        <PendingActions rows={pending.slice(0, 12)} />
        {pending.length > 12 && <p className="muted small">{pending.length - 12} more on the Pending page.</p>}
      </section>

      <div className="divisions">
        {divisions.map((d) => (
          <Link key={d.id} href={`/d/${d.id}`} className={`card div-card s-${d.status}`} title="Pending counts cover all units">
            <div className="row between"><strong>{d.name}</strong><span className={`tag t-${d.status}`}>{DIVISION_STATUS[d.status]}</span></div>
            <span className="muted small">{agentCount(d.id) ? `${agentCount(d.id)} agent${agentCount(d.id) > 1 ? "s" : ""}` : "No agents yet"}{pendingBy(d.name) ? ` · ${pendingBy(d.name)} pending` : ""}</span>
          </Link>
        ))}
      </div>

      <h2 className="section-head">This unit: {unitName}</h2>
      <div className="kpis">
        {kpis.map(([label, n, href]) => (
          <Link key={label} href={href} className="card kpi"><span className="kpi-n">{n}</span><span className="muted small">{label}</span></Link>
        ))}
      </div>

      <div className="grid">
        <div className="col-left">
          <section className="card">
            <div className="row between"><h2>Ready to publish and failed</h2><Link href="/content/new" className="btn primary">New post</Link></div>
            <ItemList items={ready} empty="No posts queued. Approve a post to queue it." />
          </section>
        </div>
        <div className="col-right">
          <section className="card">
            <div className="row between"><h2>Go-live tracker</h2><Link href="/channels" className="btn">Channels</Link></div>
            <table className="tbl">
              <thead><tr><th>Step</th><th>Channel</th><th>Status</th><th>ID set</th></tr></thead>
              <tbody>
                {ROLLOUT.map((p, i) => {
                  const c = chans.find((x) => x.platform === p);
                  return (
                    <tr key={p}>
                      <td className="muted">{i + 1}</td>
                      <td>{p.replace("_", " ")}</td>
                      <td><span className={`dot s-${c?.status ?? "off"}`} />{(c?.status ?? "not set up").replace(/_/g, " ")}</td>
                      <td>{c?.account_ref ? "Yes" : <span className="muted">No</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!cfg.n8nBaseUrl && <p className="err small">Workflows not connected (set N8N_BASE_URL).</p>}
          </section>
          <section className="card">
            <div className="row between"><h2>Recent activity</h2><Link href="/activity" className="btn">All</Link></div>
            <table className="tbl"><tbody>
              {(events.data ?? []).map((e) => (
                <tr key={e.id}><td className="muted small nowrap">{ist(e.created_at)}</td><td>{auditLine(e.actor, e.action, e.entity, e.details).text}</td></tr>
              ))}
              {!events.data?.length && <tr><td className="muted">No activity yet.</td></tr>}
            </tbody></table>
          </section>
        </div>
      </div>
    </>
  );
}

function ItemList({ items, empty }: { items: Item[]; empty: string }) {
  if (!items.length) return <p className="muted small">{empty}</p>;
  return (
    <table className="tbl"><tbody>
      {items.map((i) => (
        <tr key={i.id}>
          <td><Link href={`/content/${i.id}`}>{(i.title || i.body || "(untitled)").slice(0, 70)}</Link>
            {i.last_error && <div className="err small">{i.last_error.slice(0, 120)}</div>}</td>
          <td className="muted small">{i.channel}</td>
          <td><StatusPill status={i.status} type={i.type} /></td>
        </tr>
      ))}
    </tbody></table>
  );
}
