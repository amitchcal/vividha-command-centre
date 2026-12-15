import fs from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import type { Env } from "./env";
import { fetchJson } from "./http";

export type SendKind = "test" | "final";
export interface SendInput { env: Env; kind: SendKind; dir: string; subject: string; html: string; text: string }
export interface SendResult { sent: boolean; mode: "dry-run" | "live"; detail: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const list = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/**
 * Dry-run (default) writes the full MIME message to disk and sends nothing.
 * Live sending needs SEND_MODE=live, one recipient per message.
 */
export async function sendNewsletter({ env, kind, dir, subject, html, text }: SendInput): Promise<SendResult> {
  const to = list(kind === "test" ? env.TEST_MAIL_TO : env.MAIL_TO);
  if (!env.MAIL_FROM) throw new Error("MAIL_FROM is not set");
  if (!to.length) throw new Error(`${kind === "test" ? "TEST_MAIL_TO" : "MAIL_TO"} is not set`);
  const subj = kind === "test" ? `[TEST] ${subject}` : subject;
  const unsubUrl = /^https?:\/\//.test(env.UNSUBSCRIBE_URL) ? env.UNSUBSCRIBE_URL : undefined;
  const headers = unsubUrl ? { "List-Unsubscribe": `<${unsubUrl}>` } : undefined;

  if (env.SEND_MODE !== "live") {
    const builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
    const info = await builder.sendMail({ from: env.MAIL_FROM, to, subject: subj, html, text, headers });
    const file = path.join(dir, `${kind}_email_preview.eml`);
    await fs.writeFile(file, info.message as Buffer);
    return { sent: false, mode: "dry-run", detail: `DRY-RUN: nothing sent. Message saved to ${file}` };
  }

  if (html.includes("{{")) throw new Error("Unresolved placeholder in the email. Set UNSUBSCRIBE_URL to a real link, then re-run Stage 3.");

  const failures: string[] = [];
  const smtp = env.MAIL_PROVIDER === "smtp" ? smtpTransport(env) : undefined;
  for (const recipient of to) {
    try {
      if (smtp) await smtp.sendMail({ from: env.MAIL_FROM, to: recipient, subject: subj, html, text, headers });
      else {
        if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
        await fetchJson("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: env.MAIL_FROM, to: [recipient], subject: subj, html, text, headers }),
        });
        await sleep(600); // stay under Resend's default rate limit
      }
    } catch (e) {
      failures.push(`${recipient}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (failures.length === to.length) throw new Error(`All sends failed. ${failures[0]}`);
  const ok = to.length - failures.length;
  return { sent: true, mode: "live", detail: `Sent ${ok} of ${to.length} message(s).${failures.length ? ` Failures: ${failures.join("; ")}` : ""}` };
}

function smtpTransport(env: Env) {
  if (!env.SMTP_HOST) throw new Error("SMTP_HOST is not set");
  const port = env.SMTP_PORT ?? 587;
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: env.SMTP_SECURE ? env.SMTP_SECURE === "true" : port === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
}
