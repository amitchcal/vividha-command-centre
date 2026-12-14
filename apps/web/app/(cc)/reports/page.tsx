// Internal reports from every unit (UX review M2): the weekly report and the competitor brief. Read them; nothing goes outside.
import { loadReports } from "@/lib/pending";
import { Title, ist } from "../ui";
import MarkRead from "./MarkRead";
import SendNow from "../SendNow";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";

export default async function ReportsPage() {
  const rows = await loadReports(100);
  const brand = await currentBrand();
  const unit = (await db().from("brands").select("name").eq("id", brand).maybeSingle()).data?.name ?? brand;
  const unread = rows.filter((r) => r.unread).length;
  return (
    <>
      <Title eyebrow="All divisions · all units" title="Reports" em="to read"
        sub={`${unread} unread. Weekly numbers every Monday 08:10, competitor brief on the first Wednesday of each month at 08:20 (IST). Also sent to Telegram.`} />
      <section className="card send-now-card">
        <h2>Run a scheduled job now</h2>
        <p className="muted small">Runs at once for {unit}; the regular schedule stays as it is.</p>
        <div className="send-now-row">
          <SendNow job="weekly_report" label="Send weekly report now" unit={unit} />
          <SendNow job="competitor_brief" label="Send competitor brief now" unit={unit} />
        </div>
      </section>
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
