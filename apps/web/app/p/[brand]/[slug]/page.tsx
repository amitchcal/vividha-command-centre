// Public landing and bridge pages written by AG-12 and approved by the CEO (US-12).
// Only items with status "published" are served; everything else is a 404. No sign-in needed.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import "./landing.css";

type Sections = {
  hero?: { headline?: string; subheadline?: string; cta_label?: string; cta_url?: string };
  problem?: string[]; outcomes?: string[]; inside?: { title?: string; text?: string }[];
  who_for?: string[]; not_for?: string[]; guide?: string; faq?: { q?: string; a?: string }[];
  final_cta?: { headline?: string; cta_label?: string; cta_url?: string };
};
type Params = Promise<{ brand: string; slug: string }>;

async function load(brand: string, slug: string) {
  if (!/^[a-z0-9_]+$/.test(brand) || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const { data } = await db().from("content_items").select("title,body,meta,brand_id,brands(name,domain,theme)")
    .eq("brand_id", brand).eq("slug", slug).eq("type", "landing_page").eq("status", "published").maybeSingle();
  return data;
}

// Only https links are rendered as buttons; anything else falls back to the brand site.
const safeUrl = (u: string | undefined, fallback: string) => (u && /^https:\/\//i.test(u) ? u : fallback);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { brand, slug } = await params;
  const page = await load(brand, slug);
  if (!page) return { title: "Not found" };
  const seo = (page.meta as { seo?: { title?: string; description?: string } })?.seo || {};
  return { title: seo.title || page.title || "", description: seo.description || page.body?.slice(0, 160), robots: { index: true, follow: true } };
}

export default async function Landing({ params }: { params: Params }) {
  const { brand, slug } = await params;
  const page = await load(brand, slug);
  if (!page) notFound();
  const b = (Array.isArray(page.brands) ? page.brands[0] : page.brands) as { name: string; domain: string | null; theme: Record<string, string> } | null;
  const s = ((page.meta as { sections?: Sections })?.sections || {}) as Sections;
  const site = b?.domain ? `https://${b.domain}` : "https://accelpro.academy";
  const t = b?.theme || {};
  const style = { "--ink": t.ink || "#090b0b", "--gold": t.gold || "#d4aa22", "--ivory": t.ivory || "#f7f2e9" } as React.CSSProperties;
  const cta = (label?: string, url?: string) => label ? <a className="lp-btn" href={safeUrl(url, site)}>{label}</a> : null;
  const list = (items?: string[]) => items?.length ? <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : null;

  return (
    <main className="lp" style={style}>
      <header className="lp-top"><span className="lp-brand">{b?.name}</span></header>
      <section className="lp-hero">
        <h1>{s.hero?.headline || page.title}</h1>
        {s.hero?.subheadline && <p className="lp-sub">{s.hero.subheadline}</p>}
        {cta(s.hero?.cta_label, s.hero?.cta_url)}
      </section>
      {s.problem?.length ? <section><h2>Sound familiar?</h2>{list(s.problem)}</section> : null}
      {s.outcomes?.length ? <section><h2>What you will be able to do</h2>{list(s.outcomes)}</section> : null}
      {s.inside?.length ? (
        <section><h2>What is inside</h2>
          <div className="lp-grid">{s.inside.map((x, i) => <div key={i} className="lp-card"><h3>{x.title}</h3><p>{x.text}</p></div>)}</div>
        </section>
      ) : null}
      {(s.who_for?.length || s.not_for?.length) ? (
        <section className="lp-two">
          {s.who_for?.length ? <div><h2>Who it is for</h2>{list(s.who_for)}</div> : null}
          {s.not_for?.length ? <div><h2>Who it is not for</h2>{list(s.not_for)}</div> : null}
        </section>
      ) : null}
      {s.guide && <section><h2>Your guide</h2><p>{s.guide}</p></section>}
      {s.faq?.length ? (
        <section><h2>Questions</h2>{s.faq.map((f, i) => <details key={i}><summary>{f.q}</summary><p>{f.a}</p></details>)}</section>
      ) : null}
      <section className="lp-final">
        <h2>{s.final_cta?.headline || "Ready to start?"}</h2>
        {cta(s.final_cta?.cta_label || s.hero?.cta_label, s.final_cta?.cta_url || s.hero?.cta_url)}
      </section>
      <footer className="lp-foot">© {new Date().getFullYear()} {b?.name}. Some content on this page was drafted with AI and reviewed by our team.</footer>
    </main>
  );
}
