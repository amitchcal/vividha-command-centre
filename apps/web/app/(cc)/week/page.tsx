// Week plans (US-29): one per approved newsletter issue; newest first.
import Link from "next/link";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import { Title, ist } from "../ui";

const LABEL: Record<string, string> = { drafting: "Drafting", needs_approval: "Needs approval", approved: "Approved", rejected: "Rejected", done: "Done", failed: "Failed" };

export default async function WeeksPage() {
  const brand = await currentBrand();
  const { data: plans } = await db().from("week_plans").select("id,issue_date,start_date,status,topics,created_at").eq("brand_id", brand)
    .order("start_date", { ascending: false }).limit(30);
  return (
    <>
      <Title eyebrow="Marketing" title="Week" em="plans"
        sub="Each newsletter issue becomes seven days of short videos (YouTube, Instagram, Facebook) and LinkedIn posts on days 1, 3 and 5. Approve the week, then post from its posting pack." />
      <section className="card">
        {!plans?.length ? <p className="muted">No week plans yet. The first one is drafted after the next newsletter run.</p> : (
          <table>
            <thead><tr><th>Week starting</th><th>Issue</th><th>Topics</th><th>Status</th><th>Created</th></tr></thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/week/${p.id}`}>{p.start_date}</Link></td>
                  <td>{p.issue_date}</td>
                  <td className="small">{(p.topics as { title: string }[]).slice(0, 3).map((t) => t.title).join(" · ")}{(p.topics as unknown[]).length > 3 ? " …" : ""}</td>
                  <td><span className={`pill ${p.status}`}>{LABEL[p.status] ?? p.status}</span></td>
                  <td className="small muted">{ist(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
