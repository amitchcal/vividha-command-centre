// LinkedIn personal post (Amit's profile) through the Composio proxy and LinkedIn's Posts API.
// With a video attached it uploads a native video; with an image (the day's diagram) a single image; otherwise a text post. account_ref = urn:li:person:<id>.
// Refuses drafts that still hold a placeholder, so nothing half-written goes out.
import { imageUrl, loadVideo, videoUrl, type Ctx, type Publisher } from "../types.js";

const API = "https://api.linkedin.com/rest";
const VERSION = process.env.LINKEDIN_VERSION || "202611";
const HEADERS = [
  { name: "LinkedIn-Version", in: "header" as const, value: VERSION },
  { name: "X-Restli-Protocol-Version", in: "header" as const, value: "2.0.0" },
];

/** LinkedIn "little text" format: escape reserved characters but keep #hashtags. */
export function escapeCommentary(t: string): string {
  return t.replace(/[\\|{}@\[\]()<>*_~]/g, (c) => `\\${c}`).replace(/#(?![\p{L}\p{N}_])/gu, "\\#");
}

export function linkedinBlockers(body: string): string | null {
  if (/\[[^\]]*youtube[^\]]*\]/i.test(body)) return "a [YouTube link] placeholder is still in the post (the YouTube Short has not posted yet)";
  if (/\[my experience/i.test(body)) return "the [my experience] gap is not filled yet";
  return null;
}

async function uploadVideo(owner: string, acct: string, ctx: Ctx, item: Parameters<Publisher>[0]): Promise<string> {
  const { bytes } = await loadVideo(item, ctx);
  const init = await ctx.composio.proxy(acct, {
    endpoint: `${API}/videos?action=initializeUpload`, method: "POST", parameters: HEADERS,
    body: { initializeUploadRequest: { owner, fileSizeBytes: bytes.length, uploadCaptions: false, uploadThumbnail: false } },
  });
  const v = init.data?.value;
  if (!v?.video || !v?.uploadInstructions?.length) throw new Error("LinkedIn did not start the video upload");
  const etags: string[] = [];
  for (const part of v.uploadInstructions as { uploadUrl: string; firstByte: number; lastByte: number }[]) {
    const r = await ctx.fetch(part.uploadUrl, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: bytes.slice(part.firstByte, part.lastByte + 1) as unknown as BodyInit });
    if (!r.ok) throw new Error(`LinkedIn video part upload HTTP ${r.status}`);
    etags.push(r.headers.get("etag") ?? "");
  }
  await ctx.composio.proxy(acct, {
    endpoint: `${API}/videos?action=finalizeUpload`, method: "POST", parameters: HEADERS,
    body: { finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken ?? "", uploadedPartIds: etags } },
  });
  // Wait until LinkedIn has processed the video (usually under a minute).
  for (let i = 0; i < 30; i++) {
    const s = await ctx.composio.proxy(acct, { endpoint: `${API}/videos/${encodeURIComponent(v.video)}`, method: "GET", parameters: HEADERS });
    if (s.data?.status === "AVAILABLE") return v.video;
    if (s.data?.status === "PROCESSING_FAILED") throw new Error("LinkedIn could not process the video");
    await ctx.sleep(10_000);
  }
  throw new Error("LinkedIn is still processing the video after 5 minutes");
}

async function uploadImage(owner: string, acct: string, ctx: Ctx, url: string): Promise<string> {
  const r = await ctx.fetch(url);
  if (!r.ok) throw new Error(`Image download HTTP ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length < 1_000) throw new Error(`Image looks empty (${bytes.length} bytes)`);
  const init = await ctx.composio.proxy(acct, {
    endpoint: `${API}/images?action=initializeUpload`, method: "POST", parameters: HEADERS,
    body: { initializeUploadRequest: { owner } },
  });
  const v = init.data?.value;
  if (!v?.image || !v?.uploadUrl) throw new Error("LinkedIn did not start the image upload");
  const put = await ctx.fetch(v.uploadUrl, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: bytes as unknown as BodyInit });
  if (!put.ok) throw new Error(`LinkedIn image upload HTTP ${put.status}`);
  // Wait until LinkedIn shows the image as available (usually a few seconds).
  for (let i = 0; i < 12; i++) {
    const s = await ctx.composio.proxy(acct, { endpoint: `${API}/images/${encodeURIComponent(v.image)}`, method: "GET", parameters: HEADERS });
    if (s.data?.status === "AVAILABLE") return v.image;
    if (s.data?.status === "PROCESSING_FAILED") throw new Error("LinkedIn could not process the image");
    await ctx.sleep(5_000);
  }
  return v.image; // LinkedIn usually accepts the post while the image finishes processing
}

export const publishLinkedIn: Publisher = async (item, ch, ctx) => {
  const owner = ch.account_ref;
  if (!owner?.startsWith("urn:li:person:")) throw new Error("LinkedIn person URN missing on the Channels page");
  const body = item.body ?? "";
  const block = linkedinBlockers(body);
  if (block) throw new Error(`Not posted: ${block}`);
  const acct = ch.composio_account_id!;
  const img = videoUrl(item) ? null : imageUrl(item);
  const media = videoUrl(item) ? await uploadVideo(owner, acct, ctx, item) : img ? await uploadImage(owner, acct, ctx, img) : null;
  const res = await ctx.composio.proxy(acct, {
    endpoint: `${API}/posts`, method: "POST", parameters: HEADERS,
    body: {
      author: owner, commentary: escapeCommentary(body), visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
      ...(media ? { content: { media: img ? { id: media, altText: String(item.meta?.image_alt ?? item.title ?? "Diagram").slice(0, 300) } : { id: media, title: (item.title ?? "").slice(0, 200) } } } : {}),
    },
  });
  const urn = res.headers["x-restli-id"] || res.data?.id;
  if (!urn) throw new Error("LinkedIn did not return a post ID");
  return { postId: urn, url: `https://www.linkedin.com/feed/update/${urn}/` };
};
