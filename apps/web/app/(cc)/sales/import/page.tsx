// CSV import: source and date are required on every row. Story S-01.
import Link from "next/link";
import { listSegments } from "@/lib/salesStore";
import { Flash, Title } from "../../ui";
import { importCsv } from "../actions";
import Tabs from "../Tabs";

export const maxDuration = 300; // up to 500 rows; the import also stops itself before this limit

const TEMPLATE = "company,sector,city,website,contact name,role,email,phone,source,date\nSample Clinic One,Dental clinics,Kolkata,https://sample-one.example,Dr A,Owner,info@sample-one.example,9830000001,Public enquiry page,2026-12-22\nSample Clinic Two,Dental clinics,Kolkata,,,,,9830000002,Phone directory,22/12/2026\n";

export default async function Import({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const segments = await listSegments();
  return (
    <>
      <Title eyebrow="Sales" title="Import" em="CSV" sub="Duplicates and do-not-contact entries are skipped and named." />
      <Tabs on="/sales/import" />
      <Flash ok={sp.ok} err={sp.err} />
      <section className="card">
        {segments.length === 0 ? <p>First add a sector and city under <Link href="/sales/finder">Find prospects</Link>.</p> : (
          <form action={importCsv} className="form">
            <label>These rows belong to
              <select name="segment_id">{segments.map((s) => <option key={s.id} value={s.id}>{s.sector} · {s.city} · {s.offer}</option>)}</select>
            </label>
            <label>CSV file<input type="file" name="file" accept=".csv,text/csv" required /></label>
            <button className="btn primary">Import</button>
          </form>
        )}
        <p className="small"><a download="sales-import-template.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`}>Download a template with two sample rows</a></p>
        <p className="muted small">Required columns: <code>company</code>, <code>source</code> (link or where you got it), <code>date</code> (2026-12-21 or 21/12/2026).
          Optional: <code>sector</code>, <code>city</code>, <code>website</code>, <code>contact name</code>, <code>role</code>, <code>email</code>, <code>phone</code>. Up to 500 rows.</p>
      </section>
    </>
  );
}
