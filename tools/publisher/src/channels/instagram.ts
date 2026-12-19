// Instagram Reel: create a media container from the public video link, wait for Meta to process it, then publish.
// account_ref = Instagram professional account ID. Host is graph.instagram.com (Instagram Business Login).
import { videoUrl, type Publisher } from "../types.js";

const HOST = process.env.IG_GRAPH_HOST || "https://graph.instagram.com/v25.0";

export const publishInstagram: Publisher = async (item, ch, ctx) => {
  const ig = ch.account_ref;
  if (!ig || !/^\d{5,}$/.test(ig)) throw new Error("Instagram account ID missing on the Channels page");
  const video = videoUrl(item);
  if (!video) throw new Error("No video attached");
  const acct = ch.composio_account_id!;
  const q = (o: Record<string, string>) => Object.entries(o).map(([name, value]) => ({ name, in: "query" as const, value }));

  const c = await ctx.composio.proxy(acct, {
    endpoint: `${HOST}/${ig}/media`, method: "POST",
    parameters: q({ media_type: "REELS", video_url: video, caption: (item.body ?? "").slice(0, 2200), share_to_feed: "true" }),
  });
  const container = c.data?.id;
  if (!container) throw new Error("Instagram did not create a media container");

  // Processing usually takes 20–90 seconds; give up after about 6 minutes.
  for (let i = 0; ; i++) {
    const s = await ctx.composio.proxy(acct, { endpoint: `${HOST}/${container}`, method: "GET", parameters: q({ fields: "status_code,status" }) });
    const code = s.data?.status_code;
    if (code === "FINISHED") break;
    if (code === "ERROR" || code === "EXPIRED") throw new Error(`Instagram processing ${code}: ${s.data?.status ?? ""}`);
    if (i >= 36) throw new Error("Instagram is still processing the video after 6 minutes");
    await ctx.sleep(10_000);
  }

  const p = await ctx.composio.proxy(acct, { endpoint: `${HOST}/${ig}/media_publish`, method: "POST", parameters: q({ creation_id: container }) });
  const id = p.data?.id;
  if (!id) throw new Error("Instagram did not return a post ID");
  let url: string | null = null;
  try {
    const l = await ctx.composio.proxy(acct, { endpoint: `${HOST}/${id}`, method: "GET", parameters: q({ fields: "permalink" }) });
    url = l.data?.permalink ?? null;
  } catch { /* the post is live; the link is only a convenience */ }
  return { postId: String(id), url };
};
