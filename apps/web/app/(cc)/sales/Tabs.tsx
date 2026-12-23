import Link from "next/link";

const TABS = [["/sales", "Pipeline"], ["/sales/finder", "Find prospects"], ["/sales/outreach", "Outreach drafts"], ["/sales/followups", "Follow-ups"], ["/sales/import", "Import CSV"], ["/sales/optout", "Do not contact"]];

export default function Tabs({ on }: { on: string }) {
  return <div className="chips" style={{ marginBottom: 18 }}>{TABS.map(([href, label]) => <Link key={href} href={href} className={`chip ${on === href ? "on" : ""}`}>{label}</Link>)}</div>;
}
