// Public sign-up page for AI brief this week (CEO, 19 Dec). No login. Gold-and-black brand look.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CONSENT_TEXT, signUp } from "@/lib/subscribe";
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
    consent: f.get("consent") === "yes", ip: (h.get("x-forwarded-for") || "").split(",")[0], ua: h.get("user-agent") || "",
  });
  redirect(r.already ? "/subscribe?already=1" : r.ok ? "/subscribe?done=1" : `/subscribe?err=${encodeURIComponent(r.message)}`);
}

const gold = "#c9a227", black = "#111111";
const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const input: React.CSSProperties = { width: "100%", padding: "11px 12px", border: "1px solid #d9d2bd", borderRadius: 6, fontSize: 16, fontFamily: font, boxSizing: "border-box", background: "#fff", color: "#1f2937" };
const label: React.CSSProperties = { display: "block", fontSize: 14, fontWeight: 600, margin: "16px 0 6px", color: black };

export default async function Subscribe({ searchParams }: { searchParams: Promise<{ done?: string; already?: string; err?: string }> }) {
  const sp = await searchParams;
  return (
    <main style={{ minHeight: "100vh", background: "#f4f1e8", fontFamily: font, padding: "32px 14px" }}>
      <div style={{ maxWidth: 560, margin: "0 auto", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.08)" }}>
        <div style={{ background: black, padding: "26px 30px" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand-vividha-logo.png" alt="Vividha Enterprise, the AI shop" width={190} style={{ display: "block", height: "auto" }} />
          <h1 style={{ color: "#fff", fontSize: 30, lineHeight: 1.2, margin: "14px 0 6px", fontFamily: font }}>AI brief this week</h1>
          <p style={{ color: "#d8d1bd", fontSize: 16, lineHeight: 1.5, margin: 0 }}>
            One short email every Sunday from Amit Chakraborty: the AI news that matters at work, explained in plain words, with sources you can check.
          </p>
        </div>
        <div style={{ height: 4, background: gold }} />
        <div style={{ padding: "8px 30px 30px" }}>
          {sp.already ? (
            <div style={{ padding: "26px 0 6px" }}>
              <h2 style={{ fontSize: 22, margin: "0 0 10px", color: black }}>You&apos;re already registered.</h2>
              <p style={{ fontSize: 16, lineHeight: 1.6, color: "#1f2937", margin: 0 }}>
                This email address is already on the list, so there is nothing more to do. Your next issue arrives on Sunday.
                Can&apos;t find our emails? Check your Promotions or Spam folder.
              </p>
            </div>
          ) : sp.done ? (
            <div style={{ padding: "26px 0 6px" }}>
              <h2 style={{ fontSize: 22, margin: "0 0 10px", color: black }}>You&apos;re in. Thank you.</h2>
              <p style={{ fontSize: 16, lineHeight: 1.6, color: "#1f2937", margin: 0 }}>
                A welcome email with this week&apos;s issue is on its way. If you don&apos;t see it in a few minutes, check your Promotions or Spam folder and mark it as &ldquo;Not spam&rdquo;.
              </p>
            </div>
          ) : (
            <form action={subscribe}>
              {sp.err && <p role="alert" style={{ background: "#fdecea", color: "#8a1c12", padding: "10px 12px", borderRadius: 6, marginTop: 18, fontSize: 14 }}>{sp.err}</p>}
              <label style={label} htmlFor="first_name">First name</label>
              <input style={input} id="first_name" name="first_name" autoComplete="given-name" maxLength={60} />
              <label style={label} htmlFor="email">Email address *</label>
              <input style={input} id="email" name="email" type="email" required autoComplete="email" maxLength={254} />
              <label style={label} htmlFor="role">What do you do? <span style={{ fontWeight: 400, color: "#6b7280" }}>(optional)</span></label>
              <input style={input} id="role" name="role" placeholder="e.g. project manager, business owner, student" maxLength={80} />
              <div style={{ position: "absolute", left: "-9999px" }} aria-hidden="true">
                <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
              </div>
              <ConsentSubmit consentText={CONSENT_TEXT} />
              <p style={{ fontSize: 13, lineHeight: 1.6, color: "#6b7280", margin: "16px 0 0" }}>
                You can unsubscribe at any time by clicking the unsubscribe link at the bottom of every email. We never share your email address.
              </p>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
