// Follow-up list (phase 2): leads that were emailed and whose next email is due. Drafts are written on request, never automatically.
import Link from "next/link";
import { db } from "@/lib/db";
import { isOverdue, todayIst } from "@/lib/salesRules";
import { Flash, Title } from "../../ui";
import { draftEmail } from "../actions";
import Tabs from "../Tabs";

type Row = { id: string; next_action: string | null; next_action_on: string | null; sales_accounts: { id: string; company: string; city: string } };

export default async function FollowUps({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const today = todayIst();
  const { data, error } = await db().from("sales_opportunities").select("id,next_action,next_action_on,sales_accounts!inner(id,company,city)")
    .eq("stage", "contacted").not("next_action_on", "is", null).order("next_action_on", { ascending: true }).limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const due = rows.filter((r) => r.next_action_on! <= today), later = rows.filter((r) => r.next_action_on! > today);
  return (
    <>
      <Title eyebrow="Sales" title="Follow-" em="ups" sub="Leads you have emailed. When a lead replies, set its stage to Replied on its page; no more emails are drafted for it." />
      <Tabs on="/sales/followups" />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="card" style={{ marginBottom: 14 }}>
        <h2>Due now ({due.length})</h2>
        {due.length === 0 && <p className="muted small">Nothing due today.</p>}
        <table className="tbl"><tbody>
          {due.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/sales/${r.sales_accounts.id}`}><strong>{r.sales_accounts.company}</strong></Link><div className="muted small">{r.sales_accounts.city} · {r.next_action}</div></td>
              <td className="small">{isOverdue(r.next_action_on, "contacted", today) ? "overdue since " : "due "}{r.next_action_on}</td>
              <td><form action={draftEmail}><input type="hidden" name="opportunity_id" value={r.id} /><input type="hidden" name="back" value="followups" /><button className="btn small-btn">Write follow-up</button></form></td>
            </tr>
          ))}
        </tbody></table>
      </section>
      <section className="card">
        <h2>Coming up ({later.length})</h2>
        <table className="tbl"><tbody>{later.map((r) => <tr key={r.id}><td><Link href={`/sales/${r.sales_accounts.id}`}>{r.sales_accounts.company}</Link><div className="muted small">{r.next_action}</div></td><td className="small">{r.next_action_on}</td></tr>)}</tbody></table>
      </section>
    </>
  );
}
