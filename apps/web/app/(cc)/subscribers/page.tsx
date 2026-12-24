// Subscribers (CEO, 20 Dec): who joined the newsletter, with consent and welcome status; add people who agreed by message.
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { addSubscriber, syncUnsubscribesNow } from "../actions";
import { Flash, Title } from "../ui";

type Sub = { email: string; first_name: string | null; role: string | null; mobile: string | null; whatsapp: string | null; marketing_consent: boolean; consent_text: string; consent_at: string; source: string; brevo_ok: boolean; welcome_ok: boolean; last_error: string | null; unsubscribed_at: string | null };
type Unsub = { email: string; first_name: string | null; reason: string; unsubscribed_at: string; resubscribed_at: string | null };
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const SOURCE: Record<string, string> = { subscribe_page: "Sign-up page", added_by_ceo: "Added by you" };

export default async function Subscribers({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const brand = await currentBrand();
  const { data } = await db().from("newsletter_subscribers")
    .select("email,first_name,role,mobile,whatsapp,marketing_consent,consent_text,consent_at,source,brevo_ok,welcome_ok,last_error,unsubscribed_at").eq("brand_id", brand).order("consent_at", { ascending: false });
  const subs = (data ?? []) as Sub[];
  const { data: ud } = await db().from("newsletter_unsubscribes").select("email,first_name,reason,unsubscribed_at,resubscribed_at").eq("brand_id", brand).order("unsubscribed_at", { ascending: false });
  const unsubs = (ud ?? []) as Unsub[];
  const gone = unsubs.filter((u) => !u.resubscribed_at).length;
  const joinedAt = new Map(subs.map((x) => [x.email, x.consent_at]));
  const week = subs.filter((x) => Date.now() - Date.parse(x.consent_at) < 7 * 86400000).length;

  return (
    <>
      <Title eyebrow="Newsletter" title="Subscribers" sub={`${subs.length} joined through the Command Centre · ${week} in the last 7 days · ${gone} unsubscribed. People added to Brevo before 19 Dec (your own addresses) are not listed here.`} />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="card">
        <div className="row between">
          <h2>Share the sign-up page</h2>
          <a className="btn ghost" href="/api/subscribers">Download CSV</a>
        </div>
        <p className="small"><a href="/subscribe" target="_blank">https://vividha-command-centre.vercel.app/subscribe</a> · anyone who joins gets a welcome email with this week&apos;s issue, and you get a &ldquo;New subscriber&rdquo; email.</p>
      </section>

      <section className="card">
        <h2>Add someone who agreed by message or phone</h2>
        <form action={addSubscriber} className="grid-form">
          <label>First name<input name="first_name" maxLength={60} /></label>
          <label>Email *<input name="email" type="email" required maxLength={254} /></label>
          <label>Role (optional)<input name="role" maxLength={80} /></label>
          <label>How they agreed *<input name="note" required maxLength={200} placeholder="e.g. WhatsApp to Amit, 19 Dec" /></label>
          <button className="btn primary">Add and send welcome email</button>
        </form>
      </section>

      <section className="card">
        <h2>Everyone ({subs.length})</h2>
        {subs.length === 0 ? <p className="muted">No sign-ups yet.</p> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Mobile</th><th>WhatsApp</th><th>Offers</th><th>Joined (IST)</th><th>How</th><th>Brevo list</th><th>Welcome</th></tr></thead>
            <tbody>{subs.map((x) => (
              <tr key={x.email} title={x.consent_text}>
                <td>{x.first_name || "–"}</td><td>{x.email}{x.unsubscribed_at ? <span className="small err"> · unsubscribed</span> : null}</td><td className="small">{x.role || "–"}</td>
                <td className="small nowrap">{x.mobile || "–"}</td><td className="small nowrap">{x.whatsapp || "–"}</td><td className="small">{x.marketing_consent ? "Yes" : "–"}</td>
                <td className="small nowrap">{when(x.consent_at)}</td><td className="small">{SOURCE[x.source] ?? x.source}</td>
                <td>{x.brevo_ok ? "Yes" : <span className="err" title={x.last_error ?? ""}>No</span>}</td>
                <td>{x.welcome_ok ? "Sent" : <span className="err" title={x.last_error ?? ""}>Not sent</span>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
        <p className="small muted">Hover a row to see the exact consent wording recorded.</p>
      </section>

      <section className="card">
        <div className="row between">
          <h2>Unsubscribed ({gone})</h2>
          <form action={syncUnsubscribesNow}><button className="btn ghost">Check Brevo now</button></form>
        </div>
        <p className="small">Synced from Brevo every 6 hours. Includes people added to Brevo before 19 Dec. Never email these people again unless they sign up again.</p>
        {unsubs.length === 0 ? <p className="muted">Nobody has unsubscribed.</p> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Name</th><th>Email</th><th>Joined (IST)</th><th>Unsubscribed (IST)</th><th>How</th><th>Now</th></tr></thead>
            <tbody>{unsubs.map((u) => (
              <tr key={u.email}>
                <td>{u.first_name || "–"}</td><td>{u.email}</td>
                <td className="small nowrap">{joinedAt.has(u.email) ? when(joinedAt.get(u.email)!) : "Before 19 Dec"}</td>
                <td className="small nowrap">{when(u.unsubscribed_at)}</td>
                <td className="small">{u.reason === "blocked" ? "Unsubscribed from all our email" : "Left the newsletter list"}</td>
                <td className="small">{u.resubscribed_at ? `Rejoined ${when(u.resubscribed_at)}` : "Unsubscribed"}</td>
              </tr>))}</tbody>
          </table></div>
        )}
        <p className="small muted">The unsubscribe time is Brevo&apos;s last change on the contact, accurate to within a few hours.</p>
      </section>
    </>
  );
}
