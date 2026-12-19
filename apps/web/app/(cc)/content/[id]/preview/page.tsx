// Full email preview for a newsletter (CEO, 20 Dec): see the issue exactly as readers will, at desktop or phone width,
// then approve (sends to the list), ask for changes, or mail yourself a proof.
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { readerHtml } from "@/lib/proof";
import { decide, emailProof, requestChanges } from "../../../actions";
import { Flash, StatusPill } from "../../../ui";

type Comment = { at: string; text: string };

export default async function Preview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; w?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const brand = await currentBrand();
  const { data: item } = await db().from("content_items").select("id,type,status,title,meta,published_url").eq("id", id).eq("brand_id", brand).maybeSingle();
  if (!item || item.type !== "newsletter") notFound();
  const html = typeof item.meta?.html === "string" ? readerHtml(item.meta.html as string) : "";
  const phone = sp.w === "phone";
  const comments = (Array.isArray(item.meta?.review_comments) ? item.meta.review_comments : []) as Comment[];
  const waiting = item.status === "needs_approval";

  return (
    <>
      <div className="preview-bar card">
        <div className="row between">
          <div>
            <div className="small muted">Newsletter preview · exactly as readers will see it</div>
            <strong>{item.title}</strong>
            {item.meta?.preheader && <div className="small muted">Inbox preview line: {String(item.meta.preheader)}</div>}
          </div>
          <StatusPill status={item.status} type="newsletter" url={item.published_url} />
        </div>
        <Flash ok={sp.ok} err={sp.err} />
        <div className="row wrap">
          <Link className={`btn ${phone ? "ghost" : ""}`} href={`/content/${id}/preview`}>Desktop width</Link>
          <Link className={`btn ${phone ? "" : "ghost"}`} href={`/content/${id}/preview?w=phone`}>Phone width</Link>
          <form action={emailProof}><input type="hidden" name="id" value={id} />
            <button className="btn">Email me a proof</button></form>
          {item.meta?.proof_sent_at && <span className="small muted">Last proof sent {new Date(String(item.meta.proof_sent_at)).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} to {String(item.meta.proof_to ?? "")}</span>}
          <Link className="btn ghost" href={`/content/${id}`}>Details and history</Link>
        </div>
        {waiting && (
          <div className="row wrap preview-decide">
            <form action={decide}><input type="hidden" name="id" value={id} /><input type="hidden" name="reason" value="Approved from the email preview" />
              <input type="hidden" name="back" value={`/content/${id}/preview`} />
              <button className="btn primary" name="decision" value="approved">Approve and send to the list</button></form>
            <form action={requestChanges} className="row grow"><input type="hidden" name="id" value={id} />
              <input name="text" required maxLength={2000} placeholder="What should change? e.g. logo too small on phone; shorten the Big Story" className="grow" />
              <button className="btn">Request changes</button></form>
          </div>
        )}
        {comments.length > 0 && (
          <details open><summary className="small">Change requests ({comments.length})</summary>
            <ul className="small">{comments.map((c) => <li key={c.at}>{new Date(c.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}: {c.text}</li>)}</ul>
          </details>
        )}
      </div>
      {html
        ? <iframe title="Newsletter preview" srcDoc={html} sandbox="allow-popups allow-popups-to-escape-sandbox" className="email-frame" style={{ width: phone ? 390 : "100%", maxWidth: phone ? 390 : 720 }} />
        : <p className="flash flash-err">This issue has no designed email (HTML) stored, so only the text version exists.</p>}
    </>
  );
}
