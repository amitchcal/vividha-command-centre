// Do-not-contact list. Story S-03. Checked before a lead is added and, from phase 2, before any draft or send.
import { listSuppressions } from "@/lib/salesStore";
import { Flash, Title, ist } from "../../ui";
import { addSuppression, removeSuppression } from "../actions";
import Tabs from "../Tabs";

export default async function OptOut({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const list = (await listSuppressions()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <>
      <Title eyebrow="Sales" title="Do not" em="contact" sub="Anyone who opts out goes here." />
      <Tabs on="/sales/optout" />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="card">
        <form action={addSuppression} className="form">
          <label>Block by<select name="kind"><option value="email">Email address</option><option value="phone">Phone number</option><option value="domain">Company website or email domain</option><option value="company">Company name</option></select></label>
          <label>Value<input name="value" required maxLength={200} /></label>
          <label>Reason (optional)<input name="reason" maxLength={300} /></label>
          <button className="btn primary">Add</button>
        </form>
      </section>
      {list.length > 0 && (
        <section className="card" style={{ marginTop: 14 }}>
          <table className="tbl"><tbody>
            {list.map((x) => (
              <tr key={x.id}>
                <td>{x.value}<div className="muted small">{x.kind}</div></td>
                <td className="muted small">{x.reason}</td>
                <td className="muted small">{ist(x.created_at)}</td>
                <td><form action={removeSuppression}><input type="hidden" name="id" value={x.id} /><button className="btn small-btn ghost">Remove</button></form></td>
              </tr>
            ))}
          </tbody></table>
        </section>
      )}
    </>
  );
}
