"use client";
// Sidebar: company-wide pages, then one group per division (US-21), then system pages.
// Modules switched off for the active unit stay visible, greyed, with a "Next phase" tag (US-24).
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavDivision = { id: string; name: string; status: "live" | "starting" | "planned" };
export type NavModule = { key: string; label: string; href: string; division_id: string | null; enabled: boolean; note: string | null };

export default function Nav({ divisions, modules, pending, reports }: { divisions: NavDivision[]; modules: NavModule[]; pending: number; reports: number }) {
  const p = usePathname();
  const active = (href: string) => (href === "/" ? p === "/"
    : href === "/content" ? p === "/content" || /^\/content\/(?!new)/.test(p) : p === href || p.startsWith(`${href}/`));
  const link = (href: string, label: React.ReactNode, cls = "") => (
    <Link key={href} href={href} className={`${cls} ${active(href) ? "on" : ""}`.trim()}>{label}</Link>
  );
  const mod = (m: NavModule, cls = "") => m.enabled
    ? link(m.href, m.label, cls)
    : <Link key={m.href} href={m.href} className={`${cls} off ${active(m.href) ? "on" : ""}`.trim()} title={m.note ?? "Next phase"}>
        {m.label}<span className="tag t-next">Next phase</span>
      </Link>;

  return (
    <nav className="nav">
      {link("/", "Home")}
      {link("/pending", <>Pending actions {pending > 0 && <span className="count" title="Waiting for approval, all units">{pending}</span>}</>)}
      {link("/reports", <>Reports {reports > 0 && <span className="count" title="Unread reports, all units">{reports}</span>}</>)}

      <div className="nav-head">Divisions</div>
      {divisions.map((d) => (
        <div key={d.id} className="nav-div">
          {link(`/d/${d.id}`, <>{d.name}{d.status !== "live" && <span className={`tag t-${d.status}`}>{d.status === "starting" ? "starting" : "planned"}</span>}</>)}
          {d.id === "sales" && link("/sales", "Lead pipeline", "sub")}
          {modules.filter((m) => m.division_id === d.id).map((m) => mod(m, "sub"))}
        </div>
      ))}

      <div className="nav-head">System</div>
      {modules.filter((m) => !m.division_id).map((m) => mod(m))}
    </nav>
  );
}
