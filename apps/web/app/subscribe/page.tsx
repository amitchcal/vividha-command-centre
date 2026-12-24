// Public sign-up page for AI brief this week (CEO, 19 Dec). No login. Gold-and-black brand look.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CONSENT_TEXT, MARKETING_TEXT, signUp } from "@/lib/subscribe";
import { ConsentSubmit } from "./ConsentSubmit";

// Link preview (WhatsApp, LinkedIn, email): shows an invitation card instead of a bare address.
const TITLE = "Invitation to join my weekly AI newsletter";
const DESC = "AI brief this week: one short email every Sunday from Amit Chakraborty on the AI news that matters at work, in plain words. Free.";
export const metadata: Metadata = {
  metadataBase: new URL("https://vividha-command-centre.vercel.app"),
  title: TITLE,
  description: DESC,
  robots: { index: true, follow: true },
  openGraph: { type: "website", url: "/subscribe", siteName: "Vividha Enterprise", title: TITLE, description: DESC,
    images: [{ url: "/og-subscribe.png", width: 1200, height: 630, alt: "You're invited: AI brief this week" }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESC, images: ["/og-subscribe.png"] },
};
export const dynamic = "force-dynamic";

const BRAND = "vividha";

async function subscribe(f: FormData) {
  "use server";
  if (String(f.get("website") || "")) redirect("/subscribe?done=1"); // honeypot: bots fill hidden fields
  const h = await headers();
  const r = await signUp({
    brand: BRAND, email: String(f.get("email") || ""), firstName: String(f.get("first_name") || ""), role: String(f.get("role") || ""),
    consent: f.get("consent") === "yes", mobile: String(f.get("mobile") || ""), whatsapp: String(f.get("whatsapp") || ""),
    whatsappSame: f.get("whatsapp_same") === "yes", marketing: f.get("marketing") === "yes", ip: (h.get("x-forwarded-for") || "").split(",")[0], ua: h.get("user-agent") || "",
  });
  redirect(r.already ? "/subscribe?already=1" : r.ok ? "/subscribe?done=1" : `/subscribe?err=${encodeURIComponent(r.message)}`);
}

const ICON = "https://crxhjbilasvmemawgcsb.supabase.co/storage/v1/object/public/media/brand/email/";
const POINTS: [string, string][] = [
  ["The big story", "The one development of the week, and what it means for your job or business."],
  ["Quick updates", "The other news worth a minute, one line each, with the source."],
  ["Learning corner", "One thing you can try at work this week, step by step."],
  ["Tools worth a look", "Two AI products, tried before they are listed."],
];
const SOCIAL: [string, string, string][] = [
  ["LinkedIn", "https://www.linkedin.com/in/amitchcal", "linkedin.png"],
  ["YouTube", "https://www.youtube.com/@edugemyt", "youtube.png"],
  ["Instagram", "https://www.instagram.com/vividhaenterprise/", "instagram.png"],
  ["Facebook", "https://www.facebook.com/vividhaenterprise", "facebook.png"],
  ["Website", "https://vividhaenterprise.com", "web-gold.png"],
];

// Styles live in one block so the page can switch to one column on phones.
const CSS = `
.sp{min-height:100vh;background:#111111;background-image:radial-gradient(1200px 500px at 15% -10%,rgba(201,162,39,.18),transparent 60%),radial-gradient(900px 500px at 110% 110%,rgba(201,162,39,.10),transparent 60%);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f5f1e6;padding:40px 18px}
.sp *{box-sizing:border-box}
.sp-wrap{max-width:1080px;margin:0 auto;display:grid;grid-template-columns:1.05fr .95fr;grid-template-areas:'hero card' 'more card';column-gap:48px;align-items:start}
.sp-hero{grid-area:hero}.sp-more{grid-area:more}.sp-card{grid-area:card}
.sp-kicker{display:inline-block;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#c9a227;border:1px solid rgba(201,162,39,.45);border-radius:999px;padding:6px 12px;margin-top:28px}
.sp h1{font-size:44px;line-height:1.1;margin:16px 0 14px;font-weight:800;letter-spacing:-.5px}
.sp h1 em{font-style:normal;font-family:inherit;color:#c9a227}
.sp-lead{font-size:18px;line-height:1.6;color:#cfc8b4;margin:0 0 26px;max-width:520px}
.sp-pt{display:flex;gap:14px;margin:0 0 16px}
.sp-num{flex:0 0 30px;height:30px;border-radius:15px;background:#c9a227;color:#111;font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center}
.sp-pt b{display:block;color:#fff;font-size:16px;margin-bottom:2px}
.sp-pt span{color:#bdb6a2;font-size:15px;line-height:1.5}
.sp-stats{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid rgba(201,162,39,.3);border-radius:12px;margin:26px 0;max-width:520px}
.sp-stats div{padding:12px 6px;text-align:center;border-right:1px solid rgba(201,162,39,.2)}
.sp-stats div:last-child{border-right:0}
.sp-stats strong{display:block;color:#c9a227;font-size:17px}
.sp-stats small{color:#9c957f;font-size:11px;letter-spacing:1px;text-transform:uppercase}
.sp-author{display:flex;gap:14px;align-items:center;max-width:520px;color:#bdb6a2;font-size:14px;line-height:1.5}
.sp-author b{color:#fff}
.sp-card{background:#fff;color:#1f2937;align-self:start;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.45);overflow:hidden}
.sp-card-top{background:#c9a227;color:#111;padding:16px 26px;font-weight:800;font-size:17px}
.sp-card-top small{display:block;font-weight:500;font-size:13px;opacity:.8;margin-top:2px}
.sp-body{padding:8px 26px 26px}
.sp label.f{display:block;font-size:14px;font-weight:600;margin:16px 0 6px;color:#111}
.sp label.f i{font-style:normal;font-weight:400;color:#6b7280}
.sp input.t{width:100%;padding:12px 13px;border:1px solid #d9d2bd;border-radius:8px;font-size:16px;font-family:inherit;background:#fff;color:#1f2937;outline:none;transition:border-color .15s,box-shadow .15s}
.sp input.t:focus{border-color:#c9a227;box-shadow:0 0 0 3px rgba(201,162,39,.25)}
.sp-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.sp-opt{margin-top:20px;padding:4px 14px 14px;background:#faf7ee;border:1px solid #eee6cc;border-radius:10px}
.sp-opt-h{font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#8b6b12;margin-top:12px}
.sp-foot{max-width:1080px;margin:44px auto 0;border-top:1px solid #2a2a2a;padding-top:22px;display:flex;justify-content:space-between;align-items:center;gap:18px;flex-wrap:wrap;color:#8a8270;font-size:13px}
.sp-soc{display:flex;gap:10px}
.sp-soc img{display:block;width:32px;height:32px;transition:transform .15s}
.sp-soc a:hover img{transform:translateY(-2px)}
.sp-brands{display:flex;gap:10px;align-items:center}
.sp-brands img{width:30px;height:30px;display:block;border-radius:6px}
.sp-done{padding:30px 0 8px;text-align:center}
.sp-done .tick{width:64px;height:64px;border-radius:32px;background:#111;color:#c9a227;font-size:32px;display:flex;align-items:center;justify-content:center;margin:0 auto 14px}
@media (max-width:860px){.sp-wrap{grid-template-columns:1fr;grid-template-areas:'hero' 'card' 'more';row-gap:26px}.sp-lead{margin-bottom:4px}.sp-stats small{letter-spacing:.3px}.sp h1{font-size:34px}.sp-kicker{margin-top:18px}.sp{padding:24px 14px}}
@media (max-width:420px){.sp-two{grid-template-columns:1fr}.sp-stats strong{font-size:15px}}
`;

export default async function Subscribe({ searchParams }: { searchParams: Promise<{ done?: string; already?: string; err?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="sp">
      <style>{CSS}</style>
      <div className="sp-wrap">
        <section className="sp-hero">
          <a href="https://vividhaenterprise.com" target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-vividha-logo.png" alt="Vividha Enterprise, the AI shop" width={200} style={{ display: "block", height: "auto" }} />
          </a>
          <span className="sp-kicker">Free weekly newsletter</span>
          <h1>AI brief <em>this week</em></h1>
          <p className="sp-lead">Six minutes every Sunday on the AI news that matters at work, in plain English, with every claim linked to its source.</p>
        </section>
        <section className="sp-more">
          {POINTS.map(([t, d], i) => (
            <div className="sp-pt" key={t}><div className="sp-num">{i + 1}</div><div><b>{t}</b><span>{d}</span></div></div>
          ))}
          <div className="sp-stats">
            <div><strong>Sunday</strong><small>every week</small></div>
            <div><strong>6 min</strong><small>to read</small></div>
            <div><strong>Free</strong><small>always</small></div>
            <div><strong>No spam</strong><small>ever</small></div>
          </div>
          <div className="sp-author">
            <div className="sp-num" style={{ flex: "0 0 44px", height: 44, borderRadius: 22, fontSize: 16 }}>AC</div>
            <div>Written by <b>Amit Chakraborty</b>, founder of Vividha Enterprise. 25 years in IT, most of them running projects and products in banking and payments.</div>
          </div>
        </section>

        <section className="sp-card">
          <div className="sp-card-top">Join the readers<small>Takes about 20 seconds</small></div>
          <div className="sp-body">
            {sp.already ? (
              <div className="sp-done">
                <div className="tick">✓</div>
                <h2 style={{ fontSize: 22, margin: "0 0 10px", color: "#111" }}>You&apos;re already registered</h2>
                <p style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>This email address is already on the list. Your next issue arrives on Sunday. Can&apos;t find our emails? Check your Promotions or Spam folder.</p>
              </div>
            ) : sp.done ? (
              <div className="sp-done">
                <div className="tick">✓</div>
                <h2 style={{ fontSize: 22, margin: "0 0 10px", color: "#111" }}>You&apos;re in. Thank you.</h2>
                <p style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>A welcome email with this week&apos;s issue is on its way. If you don&apos;t see it in a few minutes, check Promotions or Spam and mark it &ldquo;Not spam&rdquo;.</p>
              </div>
            ) : (
              <form action={subscribe}>
                {sp.err && <p role="alert" style={{ background: "#fdecea", color: "#8a1c12", padding: "10px 12px", borderRadius: 8, marginTop: 18, fontSize: 14 }}>{sp.err}</p>}
                <div className="sp-two">
                  <div><label className="f" htmlFor="first_name">First name</label>
                    <input className="t" id="first_name" name="first_name" autoComplete="given-name" maxLength={60} /></div>
                  <div><label className="f" htmlFor="role">What do you do? <i>(optional)</i></label>
                    <input className="t" id="role" name="role" placeholder="e.g. project manager" maxLength={80} /></div>
                </div>
                <label className="f" htmlFor="email">Email address *</label>
                <input className="t" id="email" name="email" type="email" required autoComplete="email" maxLength={254} placeholder="you@example.com" />

                <div className="sp-opt">
                  <div className="sp-opt-h">Optional: stay in touch by phone</div>
                  <div className="sp-two">
                    <div><label className="f" htmlFor="mobile">Mobile</label>
                      <input className="t" id="mobile" name="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="98300 12345" maxLength={20} /></div>
                    <div><label className="f" htmlFor="whatsapp">WhatsApp</label>
                      <input className="t" id="whatsapp" name="whatsapp" type="tel" inputMode="tel" placeholder="if different" maxLength={20} /></div>
                  </div>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, fontSize: 14, color: "#1f2937", cursor: "pointer" }}>
                    <input type="checkbox" name="whatsapp_same" value="yes" style={{ width: 16, height: 16, accentColor: "#111" }} /> WhatsApp is the same as my mobile
                  </label>
                  <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 12, fontSize: 13, lineHeight: 1.5, color: "#4b5563", cursor: "pointer" }}>
                    <input type="checkbox" name="marketing" value="yes" style={{ marginTop: 2, width: 17, height: 17, accentColor: "#111", flex: "0 0 auto" }} />
                    <span>{MARKETING_TEXT}</span>
                  </label>
                </div>

                <div style={{ position: "absolute", left: "-9999px" }} aria-hidden="true">
                  <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
                </div>
                <ConsentSubmit consentText={CONSENT_TEXT} />
                <p style={{ fontSize: 13, lineHeight: 1.6, color: "#6b7280", margin: "14px 0 0", textAlign: "center" }}>
                  Unsubscribe any time with one click. We never share your email address or phone numbers.
                </p>
              </form>
            )}
          </div>
        </section>
      </div>

      <footer className="sp-foot">
        <div className="sp-soc">{SOCIAL.map(([n, u, f]) => (
          // eslint-disable-next-line @next/next/no-img-element
          <a key={n} href={u} target="_blank" rel="noopener" aria-label={n}><img src={ICON + f} alt={n} /></a>
        ))}</div>
        <div className="sp-brands">
          <span>Also from us:</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <a href="https://accelsmith.com" target="_blank" rel="noopener" title="AccelSmith: business automation"><img src={ICON + "accelsmith.png"} alt="AccelSmith" /></a>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <a href="https://accelpro.academy" target="_blank" rel="noopener" title="AccelPro Academy: AI training"><img src={ICON + "accelpro.png"} alt="AccelPro Academy" /></a>
        </div>
        <div>© Vividha Enterprise Private Limited, Kolkata</div>
      </footer>
    </main>
  );
}
