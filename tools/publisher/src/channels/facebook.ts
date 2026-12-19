// Facebook Page video through Composio's Facebook tool (Pages only). account_ref = Page ID.
import { videoUrl, type Publisher } from "../types.js";

export const FB_TOOL = process.env.FB_VIDEO_TOOL || "FACEBOOK_CREATE_VIDEO_POST";

export const publishFacebook: Publisher = async (item, ch, ctx) => {
  const page = ch.account_ref;
  if (!page || !/^\d{5,}$/.test(page)) throw new Error("Facebook Page ID missing on the Channels page");
  const video = videoUrl(item);
  if (!video) throw new Error("No video attached");
  const caption = item.body ?? "";
  const d = await ctx.composio.execute(FB_TOOL, ch.composio_account_id!, {
    page_id: page,
    file_url: video,
    title: (item.meta?.youtube_title ?? caption.split("\n")[0] ?? "").slice(0, 100),
    description: caption.slice(0, 5000),
    published: true,
  });
  const id = String(d.id ?? d.video_id ?? d.data?.id ?? "");
  if (!id) throw new Error("Facebook did not return a video ID");
  return { postId: id, url: `https://www.facebook.com/${page}/videos/${id}` };
};
