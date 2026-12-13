// Internal reports from every unit (UX review M2): the weekly report and the competitor brief. Read them; nothing goes outside.
import { loadReports } from "@/lib/pending";
import { Title, ist } from "../ui";
import MarkRead from "./MarkRead";

export default async function ReportsPage() {
  const rows = await loadReports(100);
  const unread = rows.filter((r) => r.unread).length;
  return (
    <>
      <Title eyebrow="All divisions · all units" title="Reports" em="to read"
        sub={`${unread} unread. Weekly numbers every Monday 08:10, competitor brief on the first Wednesday of each month at 08:20 (IST). Also sent to Telegram.`} />
      <section className="card">
        {!rows.length ? <p className="muted small">No reports yet.</p> : (
          <table className="tbl">
            <thead><tr><th>Report</th><th>Unit</th><th>From</th><th>Arrived</th><th></th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={r.unread ? "" : "row-done"}>
                <td><a href={`/api/open/${r.id}`}>{r.unread ? <strong>{r.title}</strong> : r.title}</a></td>
                <td className="small">{r.brand}</td>
                <td className="small muted">{r.agent}</td>
                <td className="small muted nowrap">{ist(r.created_at)}</td>
                <td className="act">{r.unread ? <MarkRead id={r.id} /> : <span className="muted small">Read</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </>
  );
}
