// Settings from the environment. Defaults are the safe ones: disabled and dry run.
export type Env = {
  enabled: boolean;          // PUBLISH_ENABLED=true is the master switch
  dryRun: boolean;           // PUBLISH_DRY_RUN=false is needed for real posts
  brand: string;             // CC_BRAND_ID, default vividha
  onlyItem: string | null;   // PUBLISH_ITEM_ID: post just this item (manual test)
  youtubePrivacy: "public" | "unlisted" | "private";
  staleHours: number;        // items older than this are skipped, not posted late
  supabaseUrl: string;
  supabaseKey: string;
  composioKey: string;
  contact: string;           // added to the YouTube description footer when missing
};

export function readEnv(e: NodeJS.ProcessEnv = process.env): Env {
  const privacy = (e.PUBLISH_YOUTUBE_PRIVACY || "public").toLowerCase();
  return {
    enabled: e.PUBLISH_ENABLED === "true",
    dryRun: e.PUBLISH_DRY_RUN !== "false",
    brand: e.CC_BRAND_ID || "vividha",
    onlyItem: e.PUBLISH_ITEM_ID && /^[0-9a-f-]{36}$/i.test(e.PUBLISH_ITEM_ID) ? e.PUBLISH_ITEM_ID : null,
    youtubePrivacy: (["public", "unlisted", "private"].includes(privacy) ? privacy : "private") as Env["youtubePrivacy"],
    staleHours: Number(e.PUBLISH_STALE_HOURS || 6),
    supabaseUrl: (e.SUPABASE_URL || "").replace(/\/$/, ""),
    supabaseKey: e.SUPABASE_SERVICE_ROLE_KEY || "",
    composioKey: e.COMPOSIO_API_KEY || "",
    contact: e.NEWSLETTER_CONTACT || "info@vividhaenterprise.com",
  };
}
