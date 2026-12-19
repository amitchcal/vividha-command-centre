// YouTube Short: start a resumable upload through the Composio proxy (Composio adds the OAuth token),
// then send the bytes straight to YouTube's one-time upload URL.
import { loadVideo, type Publisher } from "../types.js";

export const publishYouTube: Publisher = async (item, ch, ctx) => {
  const { bytes } = await loadVideo(item, ctx);
  const tags = (item.hashtags ?? []).map((h) => h.replace(/^#/, "")).filter(Boolean).slice(0, 15);
  const title = (item.title ?? "").slice(0, 100);
  if (!title) throw new Error("YouTube title is empty");
  let description = String(item.meta?.description ?? item.body ?? "");
  const hashLine = (item.hashtags ?? []).join(" ");
  if (hashLine && !description.includes(hashLine)) description = `${description}\n\n${hashLine}`;

  const init = await ctx.composio.proxy(ch.composio_account_id!, {
    endpoint: "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    method: "POST",
    body: {
      snippet: { title, description: description.slice(0, 4900), tags, categoryId: "27" }, // 27 = Education
      status: { privacyStatus: ctx.env.youtubePrivacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: true },
    },
    parameters: [
      { name: "X-Upload-Content-Type", in: "header", value: "video/mp4" },
      { name: "X-Upload-Content-Length", in: "header", value: String(bytes.length) },
    ],
  });
  const location = init.headers["location"];
  if (!location) throw new Error("YouTube did not return an upload URL");

  const put = await ctx.fetch(location, { method: "PUT", headers: { "content-type": "video/mp4" }, body: bytes as unknown as BodyInit });
  const j: any = await put.json().catch(() => ({}));
  if (!put.ok || !j.id) throw new Error(`YouTube upload HTTP ${put.status}: ${JSON.stringify(j).slice(0, 200)}`);
  return { postId: j.id, url: `https://youtube.com/shorts/${j.id}` };
};
