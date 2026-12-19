// LinkedIn personal post (Amit's profile) through the Composio proxy and LinkedIn's Posts API.
// With a video attached it uploads a native video; otherwise a text post. account_ref = urn:li:person:<id>.
// Refuses drafts that still hold a placeholder, so nothing half-written goes out.
import { loadVideo, videoUrl, type Ctx, type Publisher } from "../types.js";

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
  if (/\[YouTube link\]/.test(body)) return "the [YouTube link] placeholder is still in the post (the YouTube Short has not posted yet)";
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

export const publishLinkedIn: Publisher = async (item, ch, ctx) => {
  const owner = ch.account_ref;
  if (!owner?.startsWith("urn:li:person:")) throw new Error("LinkedIn person URN missing on the Channels page");
  const body = item.body ?? "";
  const block = linkedinBlockers(body);
  if (block) throw new Error(`Not posted: ${block}`);
  const acct = ch.composio_account_id!;
  const video = videoUrl(item) ? await uploadVideo(owner, acct, ctx, item) : null;
  const res = await ctx.composio.proxy(acct, {
    endpoint: `${API}/posts`, method: "POST", parameters: HEADERS,
    body: {
      author: owner, commentary: escapeCommentary(body), visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
      ...(video ? { content: { media: { id: video, title: (item.title ?? "").slice(0, 200) } } } : {}),
    },
  });
  const urn = res.headers["x-restli-id"] || res.data?.id;
  if (!urn) throw new Error("LinkedIn did not return a post ID");
  return { postId: urn, url: `https://www.linkedin.com/feed/update/${urn}/` };
};
