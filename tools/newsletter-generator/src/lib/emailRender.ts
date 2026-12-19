import { marked, type Token, type Tokens } from "marked";

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
// Brand colours (CEO, 19 Dec): gold and black frame, white body. accent = dark gold that stays readable on white.
const C = { text: "#1f2937", muted: "#6b7280", accent: "#8b6b12", gold: "#c9a227", black: "#111111", rule: "#eee6cc" };

const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeHref = (h: string) => (/^(https?:|mailto:)/i.test(h) ? h : "#");
const P_STYLE = `margin:0 0 14px 0;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.text};`;

/* ---------- HTML ---------- */

function inlineHtml(tokens: Token[] = []): string {
  return tokens
    .map((t) => {
      switch (t.type) {
        case "text":
        case "escape": {
          const x = t as Tokens.Text;
          return x.tokens?.length ? inlineHtml(x.tokens) : esc(unesc(x.text));
        }
        case "strong": return `<strong>${inlineHtml((t as Tokens.Strong).tokens)}</strong>`;
        case "em": return `<em>${inlineHtml((t as Tokens.Em).tokens)}</em>`;
        case "del": return `<s>${inlineHtml((t as Tokens.Del).tokens)}</s>`;
        case "br": return "<br>";
        case "codespan":
          return `<code style="font-family:Consolas,Menlo,monospace;background:#f3f4f6;padding:1px 4px;border-radius:3px;font-size:90%;">${esc(unesc((t as Tokens.Codespan).text))}</code>`;
        case "link": {
          const l = t as Tokens.Link;
          return `<a href="${esc(safeHref(l.href))}" target="_blank" style="color:${C.accent};text-decoration:underline;">${inlineHtml(l.tokens)}</a>`;
        }
        case "image": {
          const im = t as Tokens.Image;
          const alt = unesc(im.text).trim() || "Illustration";
          return `<img src="${esc(safeHref(im.href))}" alt="${esc(alt)}" width="536" style="display:block;width:100%;max-width:100%;height:auto;border:0;margin:12px 0;">`;
        }
        default: return esc(unesc((t as { raw?: string }).raw ?? ""));
      }
    })
    .join("");
}

/** Bulletproof button: a table cell carries the colour and padding, so it renders in Outlook too.
 *  The first button (the Big Story) is solid black and gold; later ones are light gold outlines so the page stays calm. */
let buttonsDrawn = 0;
function button(link: Tokens.Link): string {
  const solid = buttonsDrawn++ === 0;
  const cell = solid
    ? `bgcolor="${C.black}" style="background-color:${C.black};border-radius:6px;padding:11px 20px;"`
    : `bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid ${C.gold};border-radius:6px;padding:8px 16px;"`;
  const color = solid ? C.gold : C.black;
  const size = solid ? 14 : 13;
  return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:6px 0 18px 0;"><tr><td align="center" ${cell}><a href="${esc(safeHref(link.href))}" target="_blank" style="font-family:${FONT};font-size:${size}px;font-weight:bold;color:${color};text-decoration:none;display:inline-block;">${esc(plain(link.tokens))}</a></td></tr></table>`;
}

function listHtml(l: Tokens.List): string {
  const tag = l.ordered ? "ol" : "ul";
  const items = l.items
    .map((it) => {
      const inner = it.tokens.map((t) => (t.type === "text" ? inlineHtml((t as Tokens.Text).tokens ?? [t]) : blockHtml(t))).join("");
      return `<li style="margin:0 0 6px 0;">${inner}</li>`;
    })
    .join("");
  return `<${tag} style="margin:0 0 14px 0;padding-left:22px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.text};">${items}</${tag}>`;
}

function blockHtml(t: Token): string {
  switch (t.type) {
    case "heading": {
      const h = t as Tokens.Heading;
      const inner = inlineHtml(h.tokens);
      if (h.depth === 1) return "";
      if (h.depth === 2)
        return `<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:34px 0 12px 0;"><tr><td style="width:44px;height:3px;background-color:${C.gold};font-size:0;line-height:0;">&nbsp;</td></tr></table><h2 style="margin:0 0 12px 0;font-family:${FONT};font-size:22px;line-height:1.3;color:${C.black};">${inner}</h2>`;
      if (h.depth === 3)
        return `<h3 style="margin:20px 0 6px 0;font-family:${FONT};font-size:18px;line-height:1.35;color:${C.text};">${inner}</h3>`;
      return `<p style="${P_STYLE}"><strong>${inner}</strong></p>`;
    }
    case "paragraph": {
      const p = t as Tokens.Paragraph;
      const only = p.tokens.length === 1 && p.tokens[0].type === "link" ? (p.tokens[0] as Tokens.Link) : undefined;
      return only ? button(only) : `<p style="${P_STYLE}">${inlineHtml(p.tokens)}</p>`;
    }
    case "list": return listHtml(t as Tokens.List);
    case "blockquote":
      return `<blockquote style="margin:0 0 14px 0;padding:4px 0 4px 14px;border-left:3px solid ${C.accent};color:${C.muted};">${(t as Tokens.Blockquote).tokens.map(blockHtml).join("")}</blockquote>`;
    case "code":
      return `<pre style="margin:0 0 14px 0;padding:12px;background:#f3f4f6;border-radius:6px;font-family:Consolas,Menlo,monospace;font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word;color:${C.text};">${esc((t as Tokens.Code).text)}</pre>`;
    case "hr": return `<hr style="border:0;border-top:1px solid ${C.rule};margin:20px 0;">`;
    case "space": return "";
    default: return `<p style="${P_STYLE}">${esc(unesc((t as { raw?: string }).raw ?? "").trim())}</p>`;
  }
}

export interface HtmlInput {
  shell: string; md: string; subject: string; preheader: string; name: string; unsubscribe: string;
  date?: string; logoUrl?: string; contact?: string; signature?: string;
}

const SKIP_TOC = /^(introduction|closing notes?)$/i;

export function renderEmailHtml({ shell, md, subject, preheader, name, unsubscribe, date = "", logoUrl = "", contact = "", signature = "" }: HtmlInput): string {
  const tokens = marked.lexer(md);
  buttonsDrawn = 0;
  const body = tokens.map(blockHtml).join("\n");
  // "In this issue": the section names, so readers see the shape of the issue at a glance.
  const toc = tokens.filter((t): t is Tokens.Heading => t.type === "heading" && (t as Tokens.Heading).depth === 2)
    .map((h) => plain(h.tokens).trim()).filter((n) => n && !SKIP_TOC.test(n));
  const tocHtml = toc.length
    ? `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#fbf7ea" style="background-color:#fbf7ea;border:1px solid ${C.rule};border-radius:6px;margin:0 0 8px 0;"><tr><td style="padding:12px 16px;font-family:${FONT};font-size:13px;line-height:1.6;color:${C.text};"><strong style="color:${C.black};">In this issue:</strong> ${toc.map(esc).join(" &middot; ")}</td></tr></table>`
    : "";
  const nice = date ? new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
  const logo = logoUrl
    ? `<img src="${esc(safeHref(logoUrl))}" alt="Vividha Enterprise, the AI shop" width="170" style="display:block;width:170px;max-width:170px;height:auto;border:0;">`
    : `<div style="font-family:${FONT};font-size:13px;font-weight:bold;letter-spacing:2px;color:${C.gold};">VIVIDHA ENTERPRISE</div>`;
  const fill = (s: string, key: string, value: string) => s.split(`%%${key}%%`).join(value);
  let out = shell;
  out = fill(out, "SUBJECT", esc(subject));
  out = fill(out, "PREHEADER", esc(preheader));
  out = fill(out, "NAME", esc(name));
  out = fill(out, "DATE", esc(nice));
  out = fill(out, "LOGO", logo);
  out = fill(out, "TOC", tocHtml);
  out = fill(out, "CONTACT", contact ? `<a href="mailto:${esc(contact)}" style="color:${C.gold};text-decoration:none;">${esc(contact)}</a>` : "");
  out = fill(out, "SIGNATURE", esc(signature));
  out = fill(out, "UNSUBSCRIBE", esc(unsubscribe));
  return fill(out, "BODY", body);
}

/** Return a list of problems that would break email-client compatibility (empty = valid). */
export function validateEmailHtml(html: string, unsubscribe: string): string[] {
  const issues: string[] = [];
  if (!/^<!DOCTYPE html>/i.test(html.trim())) issues.push("missing DOCTYPE");
  if (/<script\b/i.test(html)) issues.push("contains a <script> element");
  if (/<link\b/i.test(html)) issues.push("contains a <link> element (external stylesheet)");
  if (/@import/i.test(html)) issues.push("contains @import");
  if (/url\(\s*["']?https?:/i.test(html)) issues.push("CSS references an external URL");
  if (!/max-width:\s*600px/i.test(html)) issues.push("missing 600px max-width container");
  if (!/@media/i.test(html)) issues.push("missing mobile media query");
  if (!/class="preheader"/.test(html)) issues.push("missing preheader text");
  if (/<img\b(?![^>]*\balt=)[^>]*>/i.test(html)) issues.push("an <img> has no alt attribute");
  if (!html.includes(esc(unsubscribe))) issues.push("missing unsubscribe placeholder");
  return issues;
}

/* ---------- Plain text ---------- */

function plain(tokens: Token[] = []): string {
  return tokens
    .map((t) => {
      const x = t as { tokens?: Token[]; text?: string; raw?: string };
      if (x.tokens?.length) return plain(x.tokens);
      return unesc(x.text ?? x.raw ?? "");
    })
    .join("");
}

function inlineText(tokens: Token[] = []): string {
  return tokens
    .map((t) => {
      switch (t.type) {
        case "link": {
          const l = t as Tokens.Link;
          const label = plain(l.tokens).trim();
          return !label || label === l.href ? l.href : `${label} (${l.href})`;
        }
        case "image": return `[Image: ${unesc((t as Tokens.Image).text) || "illustration"}]`;
        case "br": return " ";
        default: {
          const x = t as { tokens?: Token[]; text?: string; raw?: string };
          return x.tokens?.length ? inlineText(x.tokens) : unesc(x.text ?? x.raw ?? "");
        }
      }
    })
    .join("");
}

function wrap(text: string, width = 76, first = "", rest = ""): string {
  const lines: string[] = [];
  let cur = first;
  let empty = true;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (!empty && cur.length + 1 + w.length > width) { lines.push(cur); cur = rest + w; }
    else cur += (empty ? "" : " ") + w;
    empty = false;
  }
  lines.push(cur);
  return lines.join("\n");
}

function blockText(t: Token): string {
  switch (t.type) {
    case "heading": {
      const h = t as Tokens.Heading;
      const text = plain(h.tokens).trim();
      if (h.depth === 1) return "";
      if (h.depth === 2) return `\n${text.toUpperCase()}\n${"=".repeat(text.length)}`;
      return `${text}\n${"-".repeat(Math.min(text.length, 60))}`;
    }
    case "paragraph": {
      const p = t as Tokens.Paragraph;
      if (p.tokens.length === 1 && p.tokens[0].type === "link") {
        const l = p.tokens[0] as Tokens.Link;
        const label = plain(l.tokens).trim();
        return wrap(/[→>»]$/.test(label) ? `${label} ${l.href}` : `${label}: ${l.href}`);
      }
      return wrap(inlineText(p.tokens));
    }
    case "list": {
      const l = t as Tokens.List;
      return l.items
        .map((it, i) => {
          const bullet = l.ordered ? `${i + 1}. ` : "- ";
          const body = it.tokens.map((x) => (x.type === "text" ? inlineText((x as Tokens.Text).tokens ?? [x]) : inlineText((x as { tokens?: Token[] }).tokens))).join(" ");
          return wrap(body, 76, bullet, " ".repeat(bullet.length));
        })
        .join("\n");
    }
    case "blockquote":
      return (t as Tokens.Blockquote).tokens.map(blockText).filter(Boolean).join("\n\n").split("\n").map((l) => `> ${l}`).join("\n");
    case "code": return (t as Tokens.Code).text.split("\n").map((l) => `    ${l}`).join("\n");
    case "hr": return "-".repeat(40);
    case "space": return "";
    default: return unesc((t as { raw?: string }).raw ?? "").trim();
  }
}

export function renderEmailText({ md, subject, name, unsubscribe }: Pick<HtmlInput, "md" | "subject" | "name" | "unsubscribe">): string {
  const body = marked.lexer(md).map(blockText).filter((b) => b !== "").join("\n\n");
  return [name.toUpperCase(), subject, "", body, "", "-".repeat(40), `You are receiving this email because you subscribed to ${name}.`, `Unsubscribe: ${unsubscribe}`, ""]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}
