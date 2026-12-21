// Sales pipeline board across all units. Story S-02.
import Link from "next/link";
import { db } from "@/lib/db";
import { isOverdue, isSuppressed, STAGE_LABEL, STAGES, todayIst } from "@/lib/salesRules";
import { listSegments, listSuppressions } from "@/lib/salesStore";
import { Flash, Title } from "../ui";
import { qualify } from "./actions";
import Tabs from "./Tabs";

type Row = {
  id: string; stage: string; score: number; offer: string; next_action: string | null; next_action_on: string | null; value_inr: number | null;
  sales_accounts: { id: string; company: string; city: string; website: string | null; segment_id: string | null; sales_contacts: { email: string | null; phone: string | null }[] };
};
const PER_COLUMN = 60;

export default async function Pipeline({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; segment?: string }> }) {
  const sp = await searchParams;
  const [segments, blocks] = await Promise.all([listSegments(), listSuppressions()]);
  const seg = segments.find((x) => x.id === sp.segment);
  const cols = `id,stage,score,offer,next_action,next_action_on,value_inr,sales_accounts!inner(id,company,city,website,segment_id,sales_contacts(email,phone))`;
  const columns = await Promise.all(STAGES.map(async (stage) => {
    let q = db().from("sales_opportunities").select(cols, { count: "exact" }).eq("stage", stage);
    if (seg) q = q.eq("sales_accounts.segment_id", seg.id);
    const { data, count, error } = await q.order("next_action_on", { ascending: true, nullsFirst: false }).order("score", { ascending: false }).limit(PER_COLUMN);
    if (error) throw new Error(error.message);
    return { stage, rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
  }));
  const today = todayIst();
  const total = columns.reduce((n, c) => n + c.count, 0);

  return (
    <>
      <Title eyebrow="Sales" title="Lead" em="pipeline" sub={`${total} ${total === 1 ? "business" : "businesses"}. Nothing is sent from here.`} />
      <Tabs on="/sales" />
      <Flash ok={sp.ok} err={sp.err} />
      {segments.length > 1 && (
        <div className="chips" style={{ marginBottom: 14 }}>
          <Link href="/sales" className={`chip ${seg ? "" : "on"}`}>All</Link>
          {segments.map((x) => <Link key={x.id} href={`/sales?segment=${x.id}`} className={`chip ${seg?.id === x.id ? "on" : ""}`}>{x.sector} · {x.city}</Link>)}
        </div>
      )}
      {total === 0 && <p className="card muted">No leads yet. Add a sector and city under <Link href="/sales/finder">Find prospects</Link>, or <Link href="/sales/import">import a CSV</Link>.</p>}
      <div className="board">
        {columns.map((c) => (
          <section key={c.stage} className="board-col">
            <h3>{STAGE_LABEL[c.stage]} <span className="muted">{c.count}</span></h3>
            {c.rows.map((r) => {
              const a = r.sales_accounts;
              const emails = a.sales_contacts.map((x) => x.email), phones = a.sales_contacts.map((x) => x.phone);
              const blocked = isSuppressed({ company: a.company, website: a.website, emails, phones }, blocks);
              const late = isOverdue(r.next_action_on, r.stage, today);
              return (
                <article key={r.id} className={`lead ${late ? "late" : ""}`}>
                  <Link href={`/sales/${a.id}`}><strong>{a.company}</strong></Link>
                  <div className="muted small">{a.city} · score {r.score} · {[emails.some(Boolean) && "email", phones.some(Boolean) && "phone"].filter(Boolean).join(", ") || "no contact"}</div>
                  {r.next_action_on && <div className="small">{late ? "Overdue: " : "Next: "}{r.next_action || "follow up"} ({r.next_action_on})</div>}
                  {blocked && <span className="tag">do not contact</span>}
                  {r.stage === "found" && !blocked && (
                    <form action={qualify}><input type="hidden" name="id" value={r.id} /><button className="btn small-btn">Qualify</button></form>
                  )}
                </article>
              );
            })}
            {c.count > c.rows.length && <p className="muted small">{c.count - c.rows.length} more. Filter by sector to see them.</p>}
          </section>
        ))}
      </div>
    </>
  );
}
