// Newsletter sign-up (CEO, 19 Dec): consent is recorded here and in Brevo; a welcome email with the latest issue goes out at once.
import { db } from "./db";
import { cfg } from "./config";

export const CONSENT_TEXT = "I agree to receive AI brief this week by email from Amit Chakraborty, Vividha Enterprise.";
// Separate and optional (CEO, 24 Dec): offers are never bundled with the newsletter consent.
export const MARKETING_TEXT = "Optional: I also agree to receive information about services, training and offers from Vividha Enterprise and its brands (AccelPro Academy, AccelSmith) by email, phone or WhatsApp. I can withdraw this consent at any time.";
// Phone: digits with an optional leading +, 10 to 15 digits. A bare 10-digit number is taken as Indian (+91).
export function normalisePhone(raw: string): string | null | "bad" {
  const t = raw.trim();
  if (!t) return null;
  const digits = t.replace(/[\s\-().]/g, "");
  if (!/^\+?\d{10,15}$/.test(digits)) return "bad";
  if (digits.startsWith("+")) return digits;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return `+${digits}`;
}
const BREVO = "https://api.brevo.com/v3";
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
const SITE = "https://vividha-command-centre.vercel.app";

export interface SignUp { brand: string; email: string; firstName: string; role: string; consent: boolean; ip?: string; ua?: string; source?: string; consentText?: string;
  mobile?: string; whatsapp?: string; whatsappSame?: boolean; marketing?: boolean }

type BrevoSettings = { list_ids?: number[]; sender_email?: string; sender_name?: string; reply_to?: string };

async function brevo(path: string, body: unknown): Promise<{ ok: boolean; status: number; text: string }> {
  const r = await fetch(`${BREVO}${path}`, {
    method: "POST", cache: "no-store",
    headers: { "api-key": cfg.brevoKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: r.ok, status: r.status, text: (await r.text()).slice(0, 300) };
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Gold-and-black welcome email, matching the newsletter frame. */
export function welcomeHtml(firstName: string, brand: string): string {
  const hi = firstName ? `Hi ${escHtml(firstName)},` : "Hi,";
  const latest = `${SITE}/brief/${brand}/latest`;
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Welcome to AI brief this week</title></head>
<body style="margin:0;padding:0;background-color:#f4f1e8;">
<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:#f4f1e8;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" border="0" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background-color:#ffffff;">
<tr><td style="background-color:#111111;padding:24px 32px;font-family:${font};">
<img src="https://vividha-command-centre.vercel.app/brand-vividha-logo.png" alt="Vividha Enterprise, the AI shop" width="170" style="display:block;width:170px;height:auto;border:0;">
<div style="font-size:13px;font-weight:bold;letter-spacing:2px;color:#c9a227;padding-top:18px;">AI BRIEF THIS WEEK</div>
<div style="font-size:26px;line-height:1.25;font-weight:bold;color:#ffffff;padding-top:8px;">Welcome aboard</div></td></tr>
<tr><td style="height:4px;background-color:#c9a227;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:26px 32px;font-family:${font};font-size:16px;line-height:1.6;color:#1f2937;">
<p style="margin:0 0 14px 0;">${hi}</p>
<p style="margin:0 0 14px 0;">Thank you for joining. Every Sunday you will get one short email with the AI news that matters at work, explained in plain words, with sources you can check.</p>
<p style="margin:0 0 18px 0;">You don't have to wait for Sunday: this week's issue is ready for you now.</p>
<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:0 0 18px 0;"><tr><td style="background-color:#111111;border-radius:6px;padding:12px 22px;">
<a href="${latest}" target="_blank" style="font-family:${font};font-size:15px;font-weight:bold;color:#c9a227;text-decoration:none;">Read this week's issue &rarr;</a></td></tr></table>
<p style="margin:0 0 14px 0;">If there is a topic you would like me to cover, just reply to this email.</p>
<p style="margin:0;">Amit Chakraborty<br>Vividha Enterprise</p></td></tr>
<tr><td style="background-color:#111111;padding:20px 32px;font-family:${font};font-size:12px;line-height:1.7;color:#bdb6a2;">
You are receiving this because you signed up for AI brief this week. Every issue has an unsubscribe link at the bottom; you can leave at any time.<br>
<a href="mailto:info@vividhaenterprise.com" style="color:#c9a227;text-decoration:none;">info@vividhaenterprise.com</a></td></tr>
</table></td></tr></table></body></html>`;
}

export async function signUp(s: SignUp): Promise<{ ok: boolean; already?: boolean; message: string }> {
  const email = s.email.trim().toLowerCase();
  const firstName = s.firstName.trim().slice(0, 60);
  const role = s.role.trim().slice(0, 80);
  if (!EMAIL.test(email)) return { ok: false, message: "Please enter a valid email address." };
  if (!s.consent) return { ok: false, message: "Please tick the consent box to subscribe." };
  const mobile = normalisePhone(s.mobile ?? "");
  const whatsapp = s.whatsappSame ? mobile : normalisePhone(s.whatsapp ?? "");
  if (mobile === "bad") return { ok: false, message: "Please enter a valid mobile number (10 digits, or with country code)." };
  if (whatsapp === "bad") return { ok: false, message: "Please enter a valid WhatsApp number (10 digits, or with country code)." };
  const contact = {
    ...(mobile ? { mobile } : {}), ...(whatsapp ? { whatsapp } : {}),
    ...(s.marketing ? { marketing_consent: true, marketing_consent_text: MARKETING_TEXT, marketing_consent_at: new Date().toISOString() } : {}),
  };
  if (!cfg.brevoKey) return { ok: false, message: "Sign-up is not switched on yet. Please try again later." };

  const { data: profile } = await db().from("brand_profiles").select("extras").eq("brand_id", s.brand).maybeSingle();
  const bv = ((profile?.extras as { brevo?: BrevoSettings } | null)?.brevo ?? {}) as BrevoSettings;
  const listId = bv.list_ids?.[0];
  if (!listId || !bv.sender_email) return { ok: false, message: "Sign-up is not set up for this newsletter yet." };

  // Already on the list? Say so and send nothing (CEO, 19 Dec). Checks our record and Brevo (the list also holds
  // contacts added before this page existed). Someone who unsubscribed earlier is allowed to sign up again.
  const { data: known } = await db().from("newsletter_subscribers").select("brevo_ok").eq("brand_id", s.brand).eq("email", email).maybeSingle();
  let inList = !!known?.brevo_ok;
  if (!inList) {
    const r = await fetch(`${BREVO}/contacts/${encodeURIComponent(email)}`, { headers: { "api-key": cfg.brevoKey, accept: "application/json" }, cache: "no-store" });
    if (r.ok) {
      const c = (await r.json()) as { listIds?: number[]; emailBlacklisted?: boolean };
      inList = !!c.listIds?.includes(listId) && !c.emailBlacklisted;
    }
  }
  // Already registered: still keep any new phone numbers or offers consent they gave now.
  if (inList && Object.keys(contact).length && known) await db().from("newsletter_subscribers").update({ ...contact, updated_at: new Date().toISOString() }).eq("brand_id", s.brand).eq("email", email);
  if (inList) return { ok: true, already: true, message: "You're already registered with this email address. Your next issue arrives on Sunday." };

  // Our consent record first, so it exists even if Brevo is unreachable.
  const now = new Date().toISOString();
  await db().from("newsletter_subscribers").upsert({
    brand_id: s.brand, email, first_name: firstName || null, role: role || null, consent_text: s.consentText || CONSENT_TEXT, consent_at: now, source: s.source || "subscribe_page",
    ip: s.ip?.slice(0, 64) ?? null, user_agent: s.ua?.slice(0, 300) ?? null, updated_at: now, ...contact,
  }, { onConflict: "brand_id,email" });

  const add = await brevo("/contacts", { email, attributes: firstName ? { FIRSTNAME: firstName } : {}, listIds: [listId], updateEnabled: true, emailBlacklisted: false });
  let welcome = { ok: false, status: 0, text: "" };
  if (add.ok) {
    welcome = await brevo("/smtp/email", {
      sender: { name: bv.sender_name || "AI brief this week", email: bv.sender_email },
      replyTo: { email: bv.reply_to || bv.sender_email },
      to: [{ email, ...(firstName ? { name: firstName } : {}) }],
      subject: "Welcome to AI brief this week: this week's issue inside",
      htmlContent: welcomeHtml(firstName, s.brand),
      tags: ["welcome"],
    });
  }
  await db().from("newsletter_subscribers").update({
    brevo_ok: add.ok, welcome_ok: welcome.ok, updated_at: new Date().toISOString(),
    last_error: add.ok ? (welcome.ok ? null : `welcome ${welcome.status}: ${welcome.text}`) : `contact ${add.status}: ${add.text}`,
  }).eq("brand_id", s.brand).eq("email", email);

  if (!add.ok) return { ok: false, message: "Something went wrong on our side. Please try again in a few minutes." };

  // Tell the owner straight away (CEO, 19 Dec): a short note to the brand mailbox for every new subscriber.
  const owner = bv.reply_to || bv.sender_email;
  const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  await brevo("/smtp/email", {
    sender: { name: "Command Centre", email: bv.sender_email },
    to: [{ email: owner }],
    subject: `New subscriber: ${firstName || email}`,
    htmlContent: `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;">A new reader joined <b>AI brief this week</b>.</p>
<table style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;" cellpadding="4">
<tr><td><b>Name</b></td><td>${escHtml(firstName || "(not given)")}</td></tr>
<tr><td><b>Email</b></td><td>${escHtml(email)}</td></tr>
<tr><td><b>Role</b></td><td>${escHtml(role || "(not given)")}</td></tr>
<tr><td><b>Mobile</b></td><td>${escHtml(mobile || "(not given)")}</td></tr>
<tr><td><b>WhatsApp</b></td><td>${escHtml(whatsapp || "(not given)")}</td></tr>
<tr><td><b>Offers</b></td><td>${s.marketing ? "agreed" : "not agreed"}</td></tr>
<tr><td><b>Joined</b></td><td>${escHtml(when)} IST</td></tr>
<tr><td><b>Welcome email</b></td><td>${welcome.ok ? "sent" : "not sent (see Command Centre)"}</td></tr></table>`,
    tags: ["new-subscriber"],
  }).catch(() => undefined);
  return { ok: true, message: "You're in. A welcome email with this week's issue is on its way." };
}

/** Same flow, used by the Command Centre for people who agreed by message or phone. */
export const addSubscriber = signUp;
