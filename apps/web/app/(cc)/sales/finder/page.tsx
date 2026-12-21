// Sectors and cities are settings (S-12); AG-17 searches them (S-10).
import { listBrands } from "@/lib/brand";
import { db } from "@/lib/db";
import { listSegments, MAX_PER_RUN, STALE_MS, type Run, type Segment } from "@/lib/salesStore";
import { Flash, Title, ist } from "../../ui";
import { findProspects, saveSegment, setSegmentStatus } from "../actions";
import Tabs from "../Tabs";

export const maxDuration = 300; // the search runs after the response, inside this route's time limit

function Fields({ seg, brands }: { seg?: Segment; brands: { id: string; name: string }[] }) {
  return (
    <>
      {seg && <input type="hidden" name="id" value={seg.id} />}
      <label>Unit that sells
        <select name="brand_id" defaultValue={seg?.brand_id ?? "consulting"}>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      </label>
      <label>Offer<input name="offer" required maxLength={120} defaultValue={seg?.offer} placeholder="e.g. Quick website" /></label>
      <label>Sector<input name="sector" required maxLength={120} defaultValue={seg?.sector} placeholder="e.g. Dental clinics" /></label>
      <label>City<input name="city" required maxLength={80} defaultValue={seg?.city} placeholder="e.g. Kolkata" /></label>
      <label>Country<input name="country" maxLength={60} defaultValue={seg?.country ?? "India"} /></label>
      <label>Who is a good fit (optional)<textarea name="ideal" rows={2} maxLength={600} defaultValue={seg?.ideal} placeholder="e.g. Independent clinic with no website or an outdated one" /></label>
    </>
  );
}

function Result({ r }: { r: Run }) {
  const stale = r.status === "running" && Date.now() - Date.parse(r.started_at) > STALE_MS;
  if (r.status === "running" && !stale) return <p className="small"><span className="dot s-warn" />Searching since {ist(r.started_at)}. Reload in a minute.</p>;
  if (stale || r.status === "error") return <p className="small err">{ist(r.started_at)}: search failed. {r.error ?? "Timed out"}</p>;
  return (
    <details className="small">
      <summary>{ist(r.started_at)}: {r.added} added, {r.duplicates} duplicate, {r.suppressed} blocked, {r.rejected.length} rejected ({r.searches} web searches)</summary>
      <ul>{r.rejected.map((x, i) => <li key={i}>{x.company}: {x.why}</li>)}</ul>
    </details>
  );
}

export default async function Finder({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const [segments, brands, runs, counts] = await Promise.all([
    listSegments(), listBrands(),
    db().from("sales_finder_runs").select("*").order("started_at", { ascending: false }).limit(100),
    db().from("sales_accounts").select("segment_id").limit(1000),
  ]);
  const byRun = (id: string) => ((runs.data ?? []) as Run[]).filter((r) => r.segment_id === id).slice(0, 3);
  const n = (id: string) => (counts.data ?? []).filter((c) => c.segment_id === id).length;

  return (
    <>
      <Title eyebrow="Sales · AG-17" title="Find" em="prospects" sub="Searches public web pages. Every business is saved with its source link. Check the source before you contact anyone." />
      <Tabs on="/sales/finder" />
      <Flash ok={sp.ok} err={sp.err} />
      {segments.map((seg) => (
        <section key={seg.id} className="card" style={{ marginBottom: 14 }}>
          <h2>{seg.sector} · {seg.city} {seg.status === "paused" && <span className="tag">paused</span>}</h2>
          <p className="muted small">{seg.offer} · {brands.find((b) => b.id === seg.brand_id)?.name} · {n(seg.id)} on the list</p>
          <div className="row">
            {seg.status === "active" && (
              <form action={findProspects} className="row" style={{ margin: 0 }}>
                <input type="hidden" name="id" value={seg.id} />
                <label className="inline">How many
                  <select name="count" defaultValue="10">{[5, 10, MAX_PER_RUN].map((c) => <option key={c}>{c}</option>)}</select>
                </label>
                <button className="btn primary">Find prospects</button>
              </form>
            )}
            <form action={setSegmentStatus}>
              <input type="hidden" name="id" value={seg.id} /><input type="hidden" name="status" value={seg.status === "active" ? "paused" : "active"} />
              <button className="btn ghost">{seg.status === "active" ? "Pause" : "Resume"}</button>
            </form>
          </div>
          {byRun(seg.id).map((r) => <Result key={r.id} r={r} />)}
          <details className="more"><summary>Edit</summary>
            <form action={saveSegment} className="form"><Fields seg={seg} brands={brands} /><button className="btn">Save</button></form>
          </details>
        </section>
      ))}
      <section className="card">
        <h2>Add a sector and city</h2>
        <form action={saveSegment} className="form"><Fields brands={brands} /><button className="btn primary">Add</button></form>
      </section>
    </>
  );
}
