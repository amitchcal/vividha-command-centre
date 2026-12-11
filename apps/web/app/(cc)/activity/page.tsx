// Everything that happened for the active brand: CEO actions (audit log) and agent events.
import { gate } from "@/lib/gate";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { Title, ist } from "../ui";

export default async function ActivityPage() {
  const off = await gate("activity");
  if (off) return off;
  const brand = await currentBrand();
  const [audit, events] = await Promise.all([
    db().from("audit_log").select("id,actor,action,entity,entity_id,details,created_at").eq("brand_id", brand).order("created_at", { ascending: false }).limit(100),
    db().from("events").select("id,source,type,status,payload,received_at").eq("brand_id", brand).order("received_at", { ascending: false }).limit(100),
  ]);
  const rows = [
    ...(audit.data ?? []).map((a) => ({ k: `a${a.id}`, at: a.created_at, who: a.actor, what: a.action, on: `${a.entity}${a.entity_id ? ` ${String(a.entity_id).slice(0, 8)}` : ""}`, note: JSON.stringify(a.details ?? {}) })),
    ...(events.data ?? []).map((e) => ({ k: `e${e.id}`, at: e.received_at, who: e.source, what: e.type, on: e.status ?? "", note: JSON.stringify(e.payload ?? {}) })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 150);
  return (
    <>
      <Title eyebrow="Activity" title="Audit" em="trail" />
      <section className="card">
        <table className="tbl">
          <thead><tr><th>When (IST)</th><th>Who</th><th>What</th><th>On</th><th>Detail</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}><td className="muted small">{ist(r.at)}</td><td>{r.who}</td><td>{r.what.replace(/_/g, " ")}</td><td className="small">{r.on}</td><td className="muted small mono">{r.note === "{}" ? "" : r.note.slice(0, 160)}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="muted">No activity yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
