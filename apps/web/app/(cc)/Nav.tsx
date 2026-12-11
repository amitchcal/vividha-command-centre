"use client";
// Sidebar: company-wide pages, then one group per division (US-21), then system pages.
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavDivision = { id: string; name: string; status: "live" | "starting" | "planned" };

// Pages that belong to a live division. Divisions without pages yet link to their overview.
const DIVISION_PAGES: Record<string, [string, string][]> = {
  marketing: [["/content", "Content"], ["/content/new", "New post"], ["/media", "Media"], ["/channels", "Channels"], ["/competitors", "Competitors"]],
};

export default function Nav({ divisions, pending }: { divisions: NavDivision[]; pending: number }) {
  const p = usePathname();
  const active = (href: string) => (href === "/" ? p === "/"
    : href === "/content" ? p === "/content" || /^\/content\/(?!new)/.test(p) : p === href || p.startsWith(`${href}/`));
  const link = (href: string, label: React.ReactNode, cls = "") => (
    <Link key={href} href={href} className={`${cls} ${active(href) ? "on" : ""}`.trim()}>{label}</Link>
  );

  return (
    <nav className="nav">
      {link("/", "Home")}
      {link("/pending", <>Pending actions {pending > 0 && <span className="count">{pending}</span>}</>)}

      <div className="nav-head">Divisions</div>
      {divisions.map((d) => (
        <div key={d.id} className="nav-div">
          {link(`/d/${d.id}`, <>{d.name}{d.status !== "live" && <span className={`tag t-${d.status}`}>{d.status === "starting" ? "starting" : "planned"}</span>}</>)}
          {(DIVISION_PAGES[d.id] ?? []).map(([href, label]) => link(href, label, "sub"))}
        </div>
      ))}

      <div className="nav-head">System</div>
      {link("/agents", "Agents")}
      {link("/activity", "Activity")}
      {link("/health", "Health")}
    </nav>
  );
}
