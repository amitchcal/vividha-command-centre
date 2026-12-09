// Content constants shared by server and browser code (no secrets here).
export const CHANNELS = ["youtube", "instagram", "facebook", "linkedin", "linkedin_personal", "email"] as const;
export type Channel = (typeof CHANNELS)[number];

export const TYPES = ["post", "carousel", "reel", "short", "video", "story", "article", "newsletter", "reply"] as const;

export const PUBLISHER: Record<Channel, { agent: string; path: string; live: boolean }> = {
  youtube: { agent: "AG-05", path: "ag-05", live: true },
  facebook: { agent: "AG-06", path: "ag-06", live: true },
  instagram: { agent: "AG-06", path: "ag-06", live: true },
  linkedin: { agent: "AG-07", path: "ag-07", live: false },
  linkedin_personal: { agent: "AG-07", path: "ag-07", live: false },
  email: { agent: "AG-08", path: "ag-08", live: false },
};

// Statuses the n8n claim step accepts (see claim_for_publish in the database).
export const PUBLISHABLE = new Set(["scheduled", "failed"]);

export const STATUS_LABEL: Record<string, string> = {
  idea: "Idea", draft: "Draft", needs_approval: "Needs approval", approved: "Approved",
  scheduled: "Ready to publish", publishing: "Publishing", published: "Published", failed: "Failed", rejected: "Rejected",
};
