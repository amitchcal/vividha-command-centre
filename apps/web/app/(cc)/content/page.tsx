// Content queue with filters (US-03, US-04).
import { gate } from "@/lib/gate";
import Link from "next/link";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { CHANNELS, STATUS_LABEL } from "@/lib/content";
import { Flash, StatusPill, Title, ist } from "../ui";

type SP = Promise<{ status?: string; channel?: string; tests?: string; ok?: string; err?: string }>;

export default async function ContentPage({ searchParams }: { searchParams: SP }) {
  const off = await gate("content");
  if (off) return off;
  const sp = await searchParams;
  const brand = await currentBrand();
  let q = db().from("content_items").select("id,channel,type,title,body,status,scheduled_at,published_at,published_url,updated_at")
    .eq("brand_id", brand).order("updated_at", { ascending: false }).limit(200);
  if (sp.status && STATUS_LABEL[sp.status]) q = q.eq("status", sp.status);
  if (sp.channel && (CHANNELS as readonly string[]).includes(sp.channel)) q = q.eq("channel", sp.channel);
  const { data: raw, error } = await q;
  // Items made by the automated test are hidden unless asked for (UX review M4).
  const data = sp.tests ? raw : (raw ?? []).filter((i) => !(i.title ?? "").startsWith("[E2E]"));

  const link = (k: "status" | "channel", v?: string) => {
    const p = new URLSearchParams();
    const next = { status: sp.status, channel: sp.channel, [k]: v };
    if (next.status) p.set("status", next.status);
    if (next.channel) p.set("channel", next.channel);
    const s = p.toString();
    return `/content${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <Title eyebrow="Content" title="All" em="posts" />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="chips">
        <Link className={`chip ${!sp.status ? "on" : ""}`} href={link("status")}>All statuses</Link>
        {Object.entries(STATUS_LABEL).map(([k, v]) => <Link key={k} className={`chip ${sp.status === k ? "on" : ""}`} href={link("status", k)}>{v}</Link>)}
      </div>
      <div className="chips">
        <Link className={`chip ${!sp.channel ? "on" : ""}`} href={link("channel")}>All channels</Link>
        {CHANNELS.map((c) => <Link key={c} className={`chip ${sp.channel === c ? "on" : ""}`} href={link("channel", c)}>{c.replace("_", " ")}</Link>)}
      </div>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="row between"><h2>{data?.length ?? 0} posts</h2><Link href="/content/new" className="btn primary">New post</Link></div>
        {error && <p className="err">{error.message}</p>}
        <table className="tbl">
          <thead><tr><th>Post</th><th>Channel</th><th>Status</th><th>When</th><th>Link</th></tr></thead>
          <tbody>
            {(data ?? []).map((i) => (
              <tr key={i.id}>
                <td><Link href={`/content/${i.id}`}>{(i.title || i.body || "(untitled)").slice(0, 80)}</Link><div className="muted small">{i.type}</div></td>
                <td>{i.channel}</td>
                <td><StatusPill status={i.status} type={i.type} url={i.published_url} /></td>
                <td className="muted small">{ist(i.published_at || i.scheduled_at || i.updated_at)}</td>
                <td>{i.published_url ? <a href={i.published_url} target="_blank">Open</a> : <span className="muted">–</span>}</td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={5} className="muted">No posts match.</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
