import type { Composio } from "./composio.js";
import type { Env } from "./env.js";

export type Item = {
  id: string; brand_id: string; channel: string; type: string; status: string;
  title: string | null; body: string | null; hashtags: string[] | null;
  meta: Record<string, any> | null; media_refs: { kind?: string; url?: string }[] | null;
  scheduled_at: string | null; publish_attempts: number; plan_day: number | null; week_plan_id: string | null;
};
export type Channel = {
  platform: string; status: string; auto_publish: boolean;
  account_ref: string | null; composio_account_id: string | null;
};
export type Ctx = { composio: Composio; env: Env; fetch: typeof fetch; log: (m: string) => void; sleep: (ms: number) => Promise<void> };
export type Posted = { postId: string; url: string | null };
export type Publisher = (item: Item, ch: Channel, ctx: Ctx) => Promise<Posted>;

/** Downloads the attached video into memory (shorts are small). */
export async function loadVideo(item: Item, ctx: Ctx): Promise<{ bytes: Uint8Array; url: string }> {
  const url = videoUrl(item);
  if (!url) throw new Error("No video attached");
  const r = await ctx.fetch(url);
  if (!r.ok) throw new Error(`Video download HTTP ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length < 10_000) throw new Error(`Video looks empty (${bytes.length} bytes)`);
  return { bytes, url };
}

export const videoUrl = (item: Item) => (item.media_refs ?? []).find((m) => m.kind === "video" && m.url)?.url ?? null;

export const imageUrl = (item: Item) => (item.media_refs ?? []).find((m) => m.kind === "image" && m.url)?.url ?? null;
