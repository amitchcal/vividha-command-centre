// Outreach drafts (phase 2): AG-14 writes, the CEO approves, then sends by hand and marks it sent. Nothing is sent from here.
import Link from "next/link";
import { db } from "@/lib/db";
import { fullText, MAX_DRAFTS_PER_DAY, type DraftRow } from "@/lib/salesOutreach";
import type { Facts } from "@/lib/salesWriting";
import { sourceName } from "@/lib/salesWriting";
import { isSuppressed } from "@/lib/salesRules";
import { listSuppressions } from "@/lib/salesStore";
import { Flash, Title, ist } from "../../ui";
import { approveDraft, draftEmail, markDraftSent, rejectDraft, saveDraft } from "../actions";
import Tabs from "../Tabs";

// What the draft was allowed to use, shown beside it so the CEO can check each fact at its source before approving.
function Basis({ facts, accountId }: { facts: Partial<Facts> | null; accountId: string }) {
  const f = facts ?? {};
  const src = f.review_source && /^https?:\/\//.test(f.review_source) ? f.review_source : null;
  const has = f.rating || f.site_score != null || (f.site_issues ?? []).length > 0;
  return (
    <div className="muted small" style={{ borderLeft: "3px solid var(--line, #ddd)", paddingLeft: 10, margin: "8px 0" }}>
      <strong>Check before you approve</strong>
      {f.rating ? <div>Rating {f.rating}{f.review_count ? ` from ${f.review_count} ratings` : ""}, read on {src ? <a href={src} target="_blank" rel="noreferrer noopener">{sourceName(src) || "the listing"}</a> : "a listing (link missing)"}. Open it and confirm.</div> : null}
      {f.site_score != null ? <div>Website check scored {f.site_score} out of 100.{(f.site_issues ?? []).length ? ` Gaps found: ${(f.site_issues ?? []).join("; ")}.` : ""}</div> : null}
      {!has && <div>No rating or website check was used. The email rests on the lead note only.</div>}
      <div><Link href={`/sales/${accountId}`}>Open the lead</Link></div>
    </div>
  );
}

type Ready = { id: string; score: number; offer: string; sales_accounts: { id: string; company: string; city: string; website: string | null; sales_contacts: { email: string | null; phone: string | null }[] } };

export default async function Outreach({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const [{ data: drafts }, { data: brands }, { data: ready }, blocks] = await Promise.all([
    db().from("sales_outreach_drafts").select("*, sales_accounts(company)").order("created_at", { ascending: false }).limit(120),
    db().from("brands").select("id,name"),
    db().from("sales_opportunities").select("id,score,offer,sales_accounts!inner(id,company,city,website,sales_contacts(email,phone))").in("stage", ["found", "qualified"]).order("score", { ascending: false }).limit(60),
    listSuppressions(),
  ]);
  const unit = Object.fromEntries((brands ?? []).map((b) => [b.id, b.name as string]));
  const rows = (drafts ?? []) as (DraftRow & { sales_accounts: { company: string } | null })[];
  const open = new Set(rows.filter((d) => d.status === "pending" || d.status === "approved").map((d) => d.opportunity_id));
  const waiting = rows.filter((d) => d.status === "pending"), approved = rows.filter((d) => d.status === "approved");
  const done = rows.filter((d) => d.status === "sent_by_hand" || d.status === "rejected").slice(0, 15);
  const sendable = ((ready ?? []) as unknown as Ready[]).filter((r) => {
    const a = r.sales_accounts;
    return !open.has(r.id) && a.sales_contacts.some((c) => c.email) && !isSuppressed({ company: a.company, website: a.website, emails: a.sales_contacts.map((c) => c.email), phones: a.sales_contacts.map((c) => c.phone) }, blocks);
  }).slice(0, 20);

  return (
    <>
      <Title eyebrow="Sales · AG-14" title="Outreach" em="drafts" sub="AG-14 writes the email. You approve it, send it yourself from your mailbox, and mark it sent. Nothing is sent from here." />
      <Tabs on="/sales/outreach" />
      <Flash ok={sp.ok} err={sp.err} />

      <section className="card" style={{ marginBottom: 14 }}>
        <h2>Waiting for your approval ({waiting.length})</h2>
        {waiting.length === 0 && <p className="muted small">Nothing waiting. Ask for a draft below.</p>}
        {waiting.map((d) => (
          <article key={d.id} className="lead">
            <strong>{d.sales_accounts?.company}</strong> <span className="muted small">email {d.step} of 3 · to {d.to_email} · {unit[d.brand_id] ?? d.brand_id} · {ist(d.created_at)}</span>
            <Basis facts={d.facts as Partial<Facts> | null} accountId={d.account_id} />
            <form action={saveDraft} className="form">
              <input type="hidden" name="id" value={d.id} />
              <label>Subject<input name="subject" maxLength={80} defaultValue={d.subject} /></label>
              <label>Message<textarea name="body" rows={9} maxLength={2000} defaultValue={d.body} /></label>
              <button className="btn">Save edits</button>
            </form>
            <p className="muted small">Added when you copy: your signature and an opt-out line.</p>
            <div className="row">
              <form action={approveDraft}><input type="hidden" name="id" value={d.id} /><button className="btn primary">Approve</button></form>
              <form action={rejectDraft} className="row" style={{ margin: 0 }}><input type="hidden" name="id" value={d.id} /><input name="reason" maxLength={300} placeholder="Why (optional)" /><button className="btn ghost">Reject</button></form>
            </div>
          </article>
        ))}
      </section>

      <section className="card" style={{ marginBottom: 14 }}>
        <h2>Approved, ready to send by hand ({approved.length})</h2>
        {approved.length === 0 && <p className="muted small">Nothing approved and unsent.</p>}
        {approved.map((d) => (
          <article key={d.id} className="lead">
            <strong>{d.sales_accounts?.company}</strong> <span className="muted small">email {d.step} of 3 · to {d.to_email}</span>
            <p className="small"><strong>Subject:</strong> {d.subject}</p>
            <Basis facts={d.facts as Partial<Facts> | null} accountId={d.account_id} />
            <pre className="small" style={{ whiteSpace: "pre-wrap" }}>{fullText(d.body, unit[d.brand_id] ?? d.brand_id)}</pre>
            <form action={markDraftSent}><input type="hidden" name="id" value={d.id} /><button className="btn primary">I sent this, mark sent</button></form>
            <p className="muted small">Send it from the outreach mailbox, plain text, at most 5 a day per mailbox. Then press the button so the follow-up date is set.</p>
          </article>
        ))}
      </section>

      <section className="card" style={{ marginBottom: 14 }}>
        <h2>Leads ready for a first email</h2>
        <p className="muted small">Qualified or new leads that have an email and are not on the do-not-contact list, best score first. Up to {MAX_DRAFTS_PER_DAY} drafts a day.</p>
        {sendable.length === 0 && <p className="muted small">None. Find prospects first, or add an email to a lead.</p>}
        <table className="tbl"><tbody>
          {sendable.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/sales/${r.sales_accounts.id}`}><strong>{r.sales_accounts.company}</strong></Link><div className="muted small">{r.sales_accounts.city} · score {r.score}</div></td>
              <td><form action={draftEmail}><input type="hidden" name="opportunity_id" value={r.id} /><button className="btn small-btn">Write draft</button></form></td>
            </tr>
          ))}
        </tbody></table>
      </section>

      {done.length > 0 && (
        <section className="card">
          <h2>Recent</h2>
          <table className="tbl"><tbody>
            {done.map((d) => <tr key={d.id}><td>{d.sales_accounts?.company}<div className="muted small">email {d.step} · {d.subject}</div></td><td className="small">{d.status === "sent_by_hand" ? `sent ${ist(d.sent_at ?? d.created_at)}` : `rejected: ${d.reject_reason ?? ""}`}</td></tr>)}
          </tbody></table>
        </section>
      )}
    </>
  );
}
