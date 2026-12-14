// Plain-language lines for the audit trail and agent events (UX review S1, S2).
type J = Record<string, unknown> | null | undefined;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const CH: Record<string, string> = { linkedin: "LinkedIn", linkedin_personal: "LinkedIn (personal)", facebook: "Facebook", instagram: "Instagram",
  youtube: "YouTube", email: "email", web: "web page", internal: "internal report", telegram: "Telegram" };
const TYPE: Record<string, string> = { post: "post", short: "short", reel: "reel", carousel: "carousel", newsletter: "newsletter",
  outreach_email: "outreach email", reply: "reply", report: "report", brief: "brief", landing_page: "landing page" };
const what = (d: J) => {
  const t = TYPE[str(d?.type)] ?? (str(d?.type) || "item");
  const c = CH[str(d?.channel)];
  return c ? `${c} ${t === "item" ? "item" : t}` : t;
};

export type Line = { who: string; source: string; text: string; note: string };

export function auditLine(actor: string, action: string, entity: string, details: J): Line {
  const [who, via] = actor.split(":");
  const person = who === "ceo" ? "CEO" : who === "publisher" ? "Publisher" : who;
  const source = via === "telegram" ? "Telegram" : via === "web" || who === "ceo" ? "Web" : "System";
  const reason = str(details?.reason) || str(details?.note);
  const d = details ?? {};
  const map: Record<string, string> = {
    create: `${person} created a ${what(d)}${d.status ? ` (${String(d.status).replace(/_/g, " ")})` : ""}`,
    edit: `${person} edited an item`,
    status: `${person} moved an item to ${String(d.to ?? "").replace(/_/g, " ")}`,
    approve: `${person} approved a ${what(d)}`,
    reject: `${person} rejected a ${what(d)}`,
    publish: `${what(d)} published`.replace(/^./, (c) => c.toUpperCase()),
    publish_requested: `${person} sent an approved item to ${str(d.agent) || "its publisher"}`,
    upload: `${person} uploaded a media file`,
    channel_update: `${person} updated the ${CH[str(entity === "channel" ? d.platform : "")] ?? "channel"} set-up`,
    agent_on: `${person} switched an agent on`,
    agent_off: `${person} paused an agent`,
    delete: `${person} deleted an item${d.title ? ` ("${String(d.title).slice(0, 60)}")` : ""}`,
    send_now: `${person} pressed Send now: ${d.agent === "AG-13" ? "competitor brief" : d.agent === "AG-11" ? "weekly report" : "scheduled job"}`,
    competitors_update: `${person} saved the competitor list (${d.tracked ?? "?"} tracked)`,
  };
  return { who: person, source, text: map[action] ?? `${person}: ${action.replace(/_/g, " ")}`, note: reason };
}

export function eventLine(source: string, type: string, status: string | null, payload: J): Line {
  const p = payload ?? {};
  const ok = status !== "error";
  const map: Record<string, string> = {
    feed_started: `${source} started: ${str(p.task) || "scheduled job"}`,
    feed_skipped: `${source} skipped a job`,
    result: ok ? `${source} finished a draft` : `${source} failed`,
    publish: ok ? `${source} sent an item` : `${source} could not send an item`,
    publish_skipped: `${source} skipped publishing`,
  };
  return { who: source, source: "Agent", text: map[type] ?? `${source}: ${type.replace(/_/g, " ")}`,
    note: str(p.note) || str(p.error) || str(p.reason) || str(p.summary) };
}
