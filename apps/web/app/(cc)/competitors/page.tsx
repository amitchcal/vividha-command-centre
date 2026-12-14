// Competitor list per brand, read by the AG-13 competitor brief (US-23). Edit, pause, add or remove rows; save writes the whole list.
import { gate } from "@/lib/gate";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { saveCompetitors } from "../actions";
import { Flash, Title, ist } from "../ui";
import SendNow from "../SendNow";

type Competitor = { name: string; url: string; tier?: string; note?: string; active?: boolean };
const TIERS = ["direct", "mid-range", "aspirational", "watch"];
const BLANK_ROWS = 3;
const MAX_TRACKED = 8; // keep in step with MAX_SOURCES in n8n/src/wf_feed_competitors/config.js

function normalise(raw: unknown): Competitor[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => (typeof x === "string" ? { name: x, url: x } : (x as Competitor))).filter((x) => x && x.url);
}

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const off = await gate("competitors");
  if (off) return off;
  const sp = await searchParams;
  const brand = await currentBrand();
  const { data, error } = await db().from("brand_profiles").select("competitors,updated_at").eq("brand_id", brand).maybeSingle();
  const list = normalise(data?.competitors);
  const unitName = (await db().from("brands").select("name").eq("id", brand).maybeSingle()).data?.name ?? brand;
  const tracked = list.filter((c) => c.active !== false).length;
  const rows: Competitor[] = [...list, ...Array.from({ length: BLANK_ROWS }, () => ({ name: "", url: "", tier: "mid-range", active: true }))];
  return (
    <>
      <Title eyebrow="Marketing · Intelligence" title="Competitor" em="list"
        sub={`AG-13 reads the public page of each tracked competitor and sends you a brief. Use a public course or pricing page, not a login page. Up to ${MAX_TRACKED} are tracked per run, top to bottom.`} />
      <Flash ok={sp.ok} err={sp.err} />
      {error && <p className="err">{error.message}</p>}
      {!data && !error && <p className="err">This unit has no profile yet, so it has nowhere to keep competitors.</p>}
      <div className="row between">
        <p className="muted small">{tracked} tracked · {list.length - tracked} paused · last saved {ist(data?.updated_at)} · brief runs on the first Wednesday of each month, 08:20 IST</p>
        <SendNow job="competitor_brief" label="Send brief now" unit={unitName} />
      </div>
      <form action={saveCompetitors} className="card form">
        <input type="hidden" name="count" value={rows.length} />
        <div className="comp-head muted small"><span>Track</span><span>Name</span><span>Public page (https://…)</span><span>Tier</span><span>Note</span><span>Remove</span></div>
        {rows.map((c, i) => (
          <div key={i} className="comp-row">
            <input type="checkbox" name={`active_${i}`} defaultChecked={c.active !== false} aria-label="Track" />
            <input name={`name_${i}`} defaultValue={c.name} placeholder={i >= list.length ? "New competitor" : ""} maxLength={80} />
            <input name={`url_${i}`} defaultValue={c.url} placeholder="https://" maxLength={300} title={c.url || undefined} />
            <select name={`tier_${i}`} defaultValue={c.tier ?? "mid-range"}>{TIERS.map((t) => <option key={t} value={t}>{t}</option>)}</select>
            <input name={`note_${i}`} defaultValue={c.note ?? ""} maxLength={200} />
            {i < list.length
              ? <label className="bin" title="Mark for removal; it goes when you save"><input type="checkbox" name={`remove_${i}`} aria-label={`Remove ${c.name}`} />🗑</label>
              : <span />}
          </div>
        ))}
        <div className="row between">
          <span className="muted small">Empty rows are ignored. Rows marked with the bin are removed when you save. To change the order, edit names and links in place.</span>
          <button className="btn primary">Save list</button>
        </div>
      </form>
    </>
  );
}
