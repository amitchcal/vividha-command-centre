// One business: source, contacts, stage, next action, history.
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isSuppressed, STAGE_LABEL, STAGES } from "@/lib/salesRules";
import { listSuppressions } from "@/lib/salesStore";
import { Flash, Title, ist } from "../../ui";
import { addContact, addNote, deleteAccount, doNotContact, draftEmail, saveOpportunity } from "../actions";
import Tabs from "../Tabs";

export default async function Account({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: a } = await db().from("sales_accounts").select("*").eq("id", id).maybeSingle();
  if (!a) notFound();
  const [contacts, opps, acts, blocks] = await Promise.all([
    db().from("sales_contacts").select("*").eq("account_id", id).order("created_at"),
    db().from("sales_opportunities").select("*").eq("account_id", id).order("created_at"),
    db().from("sales_activities").select("*").eq("account_id", id).order("created_at", { ascending: false }).limit(50),
    listSuppressions(),
  ]);
  const people = contacts.data ?? [];
  const blocked = isSuppressed({ company: a.company, website: a.website, emails: people.map((c) => c.email), phones: people.map((c) => c.phone) }, blocks);

  return (
    <>
      <Title eyebrow={`Sales · ${a.sector} · ${a.city}`} title={a.company} sub={blocked ? "On the do-not-contact list. Do not call or write." : undefined} />
      <Tabs on="" />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid">
        <div className="col-left">
          {(opps.data ?? []).map((o) => (
            <section key={o.id} className="card">
              <h2>{o.offer}</h2>
              <p className="muted small">Score {o.score}: {(o.score_reasons as string[]).join(", ") || "no signals"}</p>
              {!blocked && <form action={draftEmail}><input type="hidden" name="opportunity_id" value={o.id} /><button className="btn small-btn">Write email draft</button></form>}
              <form action={saveOpportunity} className="form">
                <input type="hidden" name="id" value={o.id} />
                <label>Stage<select name="stage" defaultValue={o.stage}>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select></label>
                <label>Next action<input name="next_action" maxLength={200} defaultValue={o.next_action ?? ""} /></label>
                <label>Next action date<input type="date" name="next_action_on" defaultValue={o.next_action_on ?? ""} /></label>
                <label>Value in ₹<input name="value_inr" inputMode="decimal" defaultValue={o.value_inr ?? ""} /></label>
                <label>Lost reason (needed for Lost)<input name="lost_reason" maxLength={300} defaultValue={o.lost_reason ?? ""} /></label>
                <button className="btn primary">Save</button>
              </form>
            </section>
          ))}
          <section className="card">
            <h2>History</h2>
            <form action={addNote} className="form"><input type="hidden" name="account_id" value={id} /><label>Note<textarea name="note" rows={2} required /></label><button className="btn">Add note</button></form>
            <table className="tbl"><tbody>
              {(acts.data ?? []).map((x) => <tr key={x.id}><td>{x.note}<div className="muted small">{x.kind} · {x.actor}</div></td><td className="muted small">{ist(x.created_at)}</td></tr>)}
            </tbody></table>
          </section>
        </div>
        <div className="col-right">
          <section className="card">
            <h2>Source</h2>
            <p className="small">{a.source_url ? <a href={a.source_url} target="_blank" rel="noreferrer noopener">{a.source_url}</a> : a.source_note}</p>
            <p className="muted small">Captured {a.captured_on} by {a.added_by}.</p>
            {a.rating != null && <p className="small">Rating {a.rating}{a.review_count ? ` from ${a.review_count} ratings` : ""}, read by AG-17 on <a href={a.review_source} target="_blank" rel="noreferrer noopener">this listing</a>. Check it before you rely on it.</p>}
            {a.site_audit && (
              <details className="small"><summary>Website search check: {a.site_score}/100</summary>
                <ul>{((a.site_audit as { issues: string[] }).issues ?? []).map((i: string) => <li key={i}>{i}</li>)}</ul>
              </details>
            )}
            {a.website && <p className="small">Website: <a href={a.website} target="_blank" rel="noreferrer noopener">{a.domain ?? a.website}</a></p>}
          </section>
          <section className="card">
            <h2>Contacts</h2>
            {people.length === 0 && <p className="muted small">None found yet.</p>}
            {people.map((c) => (
              <p key={c.id} className="small">
                <strong>{c.name || "Business contact"}</strong>{c.role && ` · ${c.role}`}<br />
                {[c.email, c.phone].filter(Boolean).join(" · ")}<br />
                <span className="muted">{c.verified ? "Seen on the source page" : "Not confirmed: check before use"}</span>
              </p>
            ))}
            <details className="more"><summary>Add a contact</summary>
              <form action={addContact} className="form">
                <input type="hidden" name="account_id" value={id} />
                <label>Name<input name="name" maxLength={80} /></label><label>Role<input name="role" maxLength={80} /></label>
                <label>Email<input name="email" type="email" /></label><label>Phone<input name="phone" /></label>
                <label>Where it came from<input name="basis" required maxLength={300} /></label>
                <button className="btn">Add contact</button>
              </form>
            </details>
          </section>
          {!blocked && (
            <section className="card">
              <h2>Opt-out</h2>
              <form action={doNotContact} className="form"><input type="hidden" name="account_id" value={id} /><label>Reason (optional)<input name="reason" maxLength={300} /></label><button className="btn">Do not contact</button></form>
            </section>
          )}
          <section className="card">
            <h2>Delete</h2>
            <p className="muted small">Removes this business, its contacts and history. Use for test data or mistakes. Opt-outs stay on the do-not-contact list.</p>
            <form action={deleteAccount} className="form"><input type="hidden" name="account_id" value={id} />
              <label className="check"><input type="checkbox" name="confirm" value="yes" required /> Yes, delete this business</label>
              <button className="btn">Delete</button></form>
          </section>
          <Link href="/sales" className="btn ghost">Back to pipeline</Link>
        </div>
      </div>
    </>
  );
}
