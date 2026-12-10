// Content constants shared by server and browser code (no secrets here).
// "web" = landing pages served by this app (/p/<brand>/<slug>); "internal" = briefs, plans and reports for the CEO.
export const CHANNELS = ["youtube", "instagram", "facebook", "linkedin", "linkedin_personal", "email", "web", "internal"] as const;
export type Channel = (typeof CHANNELS)[number];

export const TYPES = ["post", "carousel", "reel", "short", "video", "story", "article", "newsletter", "reply",
  "landing_page", "outreach_email", "video_plan", "design_brief", "calendar", "report", "brief", "ad_plan"] as const;

export const PUBLISHER: Record<Channel, { agent: string; path: string; live: boolean }> = {
  youtube: { agent: "AG-05", path: "ag-05", live: true },
  facebook: { agent: "AG-06", path: "ag-06", live: true },
  instagram: { agent: "AG-06", path: "ag-06", live: true },
  linkedin: { agent: "AG-07", path: "ag-07", live: false },
  linkedin_personal: { agent: "AG-07", path: "ag-07", live: false },
  // Outreach emails and support replies are sent from the brand mailbox once approved; newsletters: see publisherFor.
  email: { agent: "Brand mailbox (sends on approval)", path: "act-email-send", live: true },
  // Live as soon as they are approved: no platform to publish to.
  web: { agent: "Landing page (live on approval)", path: "", live: false },
  internal: { agent: "CEO only (no publishing)", path: "", live: false },
};

// Newsletters go to Brevo as a draft campaign (never sent automatically); other emails are sent from the brand mailbox.
export const NEWSLETTER_PUBLISHER = { agent: "Brevo newsletter (draft campaign)", path: "act-newsletter", live: true };
export function publisherFor(channel: string, type?: string | null) {
  if (channel === "email" && type === "newsletter") return NEWSLETTER_PUBLISHER;
  return PUBLISHER[channel as Channel];
}

// Statuses the n8n claim step accepts (see claim_for_publish in the database).
export const PUBLISHABLE = new Set(["scheduled", "failed"]);

export const STATUS_LABEL: Record<string, string> = {
  idea: "Idea", draft: "Draft", needs_approval: "Needs approval", approved: "Approved",
  scheduled: "Ready to publish", publishing: "Publishing", published: "Published", failed: "Failed", rejected: "Rejected",
};
