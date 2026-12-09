// CEO Home: what needs a decision, what is going out, channel readiness, recent activity.
import Link from "next/link";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { cfg } from "@/lib/config";
import { StatusPill, Title, ist } from "./ui";

type Item = { id: string; channel: string; type: string; title: string | null; body: string | null; status: string; scheduled_at: string | null; updated_at: string; last_error: string | null };

// Go-live order agreed with the CEO: Meta + Instagram, YouTube, LinkedIn, email.
const ROLLOUT = ["facebook", "instagram", "youtube", "linkedin", "linkedin_personal", "email"];

export default async function Home() {
  const brand = await currentBrand();
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const [items, channels, events, published7] = await Promise.all([
    db().from("content_items").select("id,channel,type,title,body,status,scheduled_at,updated_at,last_error").eq("brand_id", brand).order("updated_at", { ascending: false }).limit(200),
    db().from("channels").select("platform,status,account_ref,credential_name,daily_limit").eq("brand_id", brand),
    db().from("audit_log").select("id,actor,action,entity,entity_id,created_at").eq("brand_id", brand).order("created_at", { ascending: false }).limit(8),
    db().from("content_items").select("id", { count: "exact", head: true }).eq("brand_id", brand).eq("status", "published").gte("published_at", since),
  ]);
  const all = (items.data ?? []) as Item[];
  const count = (st: string[]) => all.filter((i) => st.includes(i.status)).length;
  const waiting = all.filter((i) => ["needs_approval"].includes(i.status)).slice(0, 6);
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
      <Title eyebrow="CEO Home" title="Marketing" em="Command Centre" sub="Create, approve and publish across every channel. Each step below is one click." />
      <div className="kpis">
        {kpis.map(([label, n, href]) => (
          <Link key={label} href={href} className="card kpi"><span className="kpi-n">{n}</span><span className="muted small">{label}</span></Link>
        ))}
      </div>

      <div className="grid">
        <div className="col-left">
          <section className="card">
            <div className="row between"><h2>Waiting for your approval</h2><Link href="/content/new" className="btn primary">New post</Link></div>
            <ItemList items={waiting} empty="Nothing waiting. Agent drafts and your own drafts sent for approval appear here." />
          </section>
          <section className="card">
            <h2>Ready to publish and failed</h2>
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
            <p className="muted small">n8n: {cfg.n8nBaseUrl ? <code>{cfg.n8nBaseUrl.replace(/^https:\/\//, "")}</code> : <span className="err">not connected (set N8N_BASE_URL)</span>}</p>
          </section>
          <section className="card">
            <div className="row between"><h2>Recent activity</h2><Link href="/activity" className="btn">All</Link></div>
            <table className="tbl"><tbody>
              {(events.data ?? []).map((e) => (
                <tr key={e.id}><td className="muted small">{ist(e.created_at)}</td><td>{e.actor}</td><td>{e.action.replace(/_/g, " ")}</td><td className="muted small">{e.entity}</td></tr>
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
          <td><StatusPill status={i.status} /></td>
        </tr>
      ))}
    </tbody></table>
  );
}
