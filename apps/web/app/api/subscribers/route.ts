// CSV export of the active brand's newsletter subscribers (signed-in users only).
import { isSignedIn } from "@/lib/auth";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";

const csv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function GET() {
  if (!(await isSignedIn())) return new Response("Sign in first", { status: 401 });
  const brand = await currentBrand();
  const { data } = await db().from("newsletter_subscribers").select("first_name,email,role,mobile,whatsapp,marketing_consent,consent_at,source,consent_text,brevo_ok,welcome_ok,unsubscribed_at")
    .eq("brand_id", brand).order("consent_at");
  const head = "first_name,email,role,mobile,whatsapp,offers_consent,consent_at,source,consent_text,in_brevo_list,welcome_sent,unsubscribed_at";
  const rows = (data ?? []).map((r) => [r.first_name, r.email, r.role, r.mobile, r.whatsapp, r.marketing_consent, r.consent_at, r.source, r.consent_text, r.brevo_ok, r.welcome_ok, r.unsubscribed_at].map(csv).join(","));
  return new Response([head, ...rows].join("\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="subscribers-${brand}.csv"` } });
}
