"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  ["/", "Home"],
  ["/content", "Content"],
  ["/content/new", "New post"],
  ["/media", "Media"],
  ["/channels", "Channels"],
  ["/agents", "Agents"],
  ["/activity", "Activity"],
  ["/health", "Health"],
] as const;

export default function Nav() {
  const p = usePathname();
  const active = (href: string) => (href === "/" ? p === "/" : href === "/content" ? p === "/content" || /^\/content\/(?!new)/.test(p) : p.startsWith(href));
  return (
    <nav className="nav">
      {ITEMS.map(([href, label]) => (
        <Link key={href} href={href} className={active(href) ? "on" : ""}>{label}</Link>
      ))}
    </nav>
  );
}
