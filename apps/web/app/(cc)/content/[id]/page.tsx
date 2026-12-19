// One post: edit, approve or reject, publish now, reset after a failure, and its full history.
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { PUBLISHABLE, publisherFor } from "@/lib/content";
import ContentForm from "../../ContentForm";
import { decide, deleteItem, publishNow, resetItem, setStatus, updateContent } from "../../actions";
import { Flash, StatusPill, Title, ist, istInput, pillarNames } from "../../ui";
import AutoRefresh from "./AutoRefresh";

export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const brand = await currentBrand();
  const { data: item } = await db().from("content_items").select("*").eq("id", id).eq("brand_id", brand).maybeSingle();
  if (!item) notFound();

  const [events, runs, approvals, audit, profile] = await Promise.all([
    db().from("events").select("id,source,type,status,payload,received_at").eq("brand_id", brand).contains("payload", { content_item_id: id }).order("received_at", { ascending: false }).limit(20),
    db().from("agent_runs").select("id,agent_id,status,error,started_at,duration_ms,output").eq("brand_id", brand).contains("input", { content_item_id: id }).order("started_at", { ascending: false }).limit(20),
    db().from("approvals").select("id,decision,reason,decided_via,decided_at").eq("content_item_id", id).order("decided_at", { ascending: false }),
    db().from("audit_log").select("id,actor,action,details,created_at").eq("brand_id", brand).eq("entity_id", id).order("created_at", { ascending: false }).limit(30),
    db().from("brand_profiles").select("pillars").eq("brand_id", brand).maybeSingle(),
  ]);

  const pub = publisherFor(item.channel, item.type);
  const editable = !["publishing", "published"].includes(item.status);
  const canDecide = ["idea", "draft", "needs_approval", "approved"].includes(item.status);
  const canPublish = PUBLISHABLE.has(item.status) && !item.published_url;
  const canReset = ["failed", "publishing"].includes(item.status) && !item.published_url;
  const isReport = item.channel === "internal";
  const CHANNEL_NAME: Record<string, string> = { linkedin: "LinkedIn", linkedin_personal: "LinkedIn (personal)", facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", email: "Email", web: "Web page" };
  const publisherText = isReport ? "Internal: read in the Command Centre"
    : pub.live ? pub.agent : `${CHANNEL_NAME[item.channel] ?? item.channel} (connects after API approval)`;
  const media = (Array.isArray(item.media_refs) ? item.media_refs : []) as { url: string; kind: string }[];

  return (
    <>
      {(item.status === "publishing" || sp.ok?.startsWith("Sent to n8n")) && <AutoRefresh seconds={10} />}
      <div className="row"><Link href="/content" className="btn ghost">← All posts</Link></div>
      <Title eyebrow={`${item.channel} · ${item.type}`} title={(item.title || item.body || "Untitled").slice(0, 80)} />
      <Flash ok={sp.ok} err={sp.err} />

      <div className="grid">
        <div className="col-left">
          <section className="card">
            <div className="row between"><h2>Status</h2><StatusPill status={item.status} type={item.type} url={item.published_url} /></div>
            <dl className="facts">
              <dt>{isReport ? "Delivered" : "Publisher"}</dt><dd>{publisherText}</dd>
              {!isReport && <><dt>Planned for</dt><dd>{ist(item.scheduled_at)}</dd></>}
              {!isReport && <><dt>{item.type === "newsletter" ? (item.published_url?.includes("/report/") ? "Brevo report" : "Brevo draft") : "Published"}</dt><dd>{item.published_url ? <a href={item.published_url} target="_blank">{item.published_url}</a> : "–"}</dd></>}
              {item.publish_attempts > 0 && <><dt>Attempts</dt><dd>{item.publish_attempts}</dd></>}
            </dl>
            {item.last_error && <p className="flash flash-err">Last error: {item.last_error}</p>}

            <div className="actions">
              {item.type === "newsletter" && <Link className="btn primary" href={`/content/${id}/preview`}>Open email preview</Link>}
              {!isReport && canPublish && (
                <form action={publishNow}><input type="hidden" name="id" value={id} />
                  <button className="btn primary" disabled={!pub.live}>Publish now</button></form>
              )}
              {canReset && (
                <form action={resetItem}><input type="hidden" name="id" value={id} /><button className="btn">Reset to Ready</button></form>
              )}
              {!isReport && ["draft", "idea", "rejected"].includes(item.status) && (
                <form action={setStatus}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="needs_approval" /><button className="btn">Send for approval</button></form>
              )}
              {!isReport && ["scheduled", "needs_approval", "rejected"].includes(item.status) && (
                <form action={setStatus}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="draft" /><button className="btn ghost">Back to draft</button></form>
              )}
            </div>

            {["draft", "idea", "rejected"].includes(item.status) && (
              <form action={deleteItem} className="row"><input type="hidden" name="id" value={id} />
                <button className="btn ghost" title="Removes this item for good">Delete</button></form>
            )}

            {isReport && item.status === "needs_approval" && (
              <form action={decide} className="decide"><input type="hidden" name="id" value={id} />
                <input type="hidden" name="reason" value="Read" />
                <button className="btn primary" name="decision" value="approved">Mark as read</button></form>
            )}

            {!isReport && canDecide && (
              <form action={decide} className="decide">
                <input type="hidden" name="id" value={id} />
                <label>Reason (needed for reject)<input name="reason" placeholder="e.g. Hook is weak; add a number" /></label>
                <div className="row">
                  <button className="btn primary" name="decision" value="approved">Approve</button>
                  <button className="btn" name="decision" value="rejected">Reject</button>
                </div>
              </form>
            )}
          </section>

          {media.length > 0 && (
            <section className="card">
              <h2>Media</h2>
              <div className="media-grid">
                {media.map((m) => (
                  <a key={m.url} href={m.url} target="_blank" className="media-tile">
                    {m.kind === "video" ? <video src={m.url} muted playsInline preload="metadata" /> : <img src={m.url} alt="" />}
                  </a>
                ))}
              </div>
            </section>
          )}

          {item.meta && Object.keys(item.meta).length > 0 && (
            <section className="card">
              <div className="row between"><h2>Agent output details</h2>{item.agent_id && <span className="pill">{item.agent_id}</span>}</div>
              {item.type === "landing_page" && item.slug && (
                <p>{item.status === "published"
                  ? <a href={`/p/${item.brand_id}/${item.slug}`} target="_blank">Open the live page</a>
                  : <span className="muted">The page goes live at /p/{item.brand_id}/{item.slug} when approved.</span>}</p>
              )}
              {Array.isArray(item.meta.warnings) && item.meta.warnings.map((w: string) => <p key={w} className="flash flash-err">{w}</p>)}
              <pre className="pre small">{JSON.stringify(item.meta, null, 2)}</pre>
            </section>
          )}

          <section className="card">
            <h2>History</h2>
            <table className="tbl"><tbody>
              {[
                ...(runs.data ?? []).map((r) => ({ k: `r${r.id}`, at: r.started_at, who: r.agent_id, what: `run ${r.status}${r.duration_ms ? ` · ${Math.round(r.duration_ms / 1000)} s` : ""}`, note: r.error || "" })),
                ...(events.data ?? []).map((e) => ({ k: `e${e.id}`, at: e.received_at, who: e.source, what: e.type.replace(/_/g, " "), note: (e.payload as { reason?: string; error?: string } | null)?.reason || (e.payload as { error?: string } | null)?.error || "" })),
                ...(approvals.data ?? []).map((a) => ({ k: `a${a.id}`, at: a.decided_at, who: a.decided_via, what: a.decision, note: a.reason || "" })),
                ...(audit.data ?? []).map((a) => ({ k: `l${a.id}`, at: a.created_at, who: a.actor, what: a.action.replace(/_/g, " "), note: (a.details as { note?: string } | null)?.note || "" })),
              ].sort((a, b) => (a.at < b.at ? 1 : -1)).map((h) => (
                <tr key={h.k}><td className="muted small">{ist(h.at)}</td><td>{h.who}</td><td>{h.what}</td><td className="muted small">{h.note}</td></tr>
              ))}
            </tbody></table>
          </section>
        </div>

        <div className="col-right">
          {isReport ? (
            <section className="card">
              <h2>Report</h2>
              <div className="report-body">{item.body}</div>
            </section>
          ) : editable ? (
            <ContentForm action={updateContent} isNew={false} pillars={pillarNames(profile.data?.pillars)} item={{
              id, channel: item.channel, type: item.type, title: item.title, body: item.body, pillar: item.pillar,
              hashtags: item.hashtags, media: media.map((m) => m.url).join("\n"), scheduled: istInput(item.scheduled_at),
            }} />
          ) : (
            <section className="card">
              <h2>Content</h2>
              <p><strong>{item.title}</strong></p>
              <p className="pre">{item.body}</p>
              <p className="muted small">{(item.hashtags || []).map((t: string) => `#${t}`).join(" ")}</p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
