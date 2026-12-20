// Makes the Short for each week-plan day that has no video yet, using AITuber with our own script.
// Flow per day: generate -> wait -> export 1080p -> wait -> download -> store in Supabase `media`
// -> attach to that day's posts -> send the video posts back for CEO approval. Never publishes.
import { buildScript, totalSeconds, type Scene } from "./script.js";

const AT = "https://app.aituber.app/api/v1";
const env = process.env;
const SB = (env.SUPABASE_URL || "").replace(/\/$/, "");
const SK = env.SUPABASE_SERVICE_ROLE_KEY || "";
const KEY = env.AITUBER_API_KEY || "";
const PLAN = env.WEEK_PLAN_ID || "";
const DAYS = parseDays(env.DAYS || "1-7");
const DRY = env.DRY_RUN === "true";
const BRAND = env.CC_BRAND_ID || "vividha";
const STYLE = env.AITUBER_IMAGE_STYLE || "3d-pixar";
const QUALITY = env.AITUBER_IMAGE_QUALITY || "good";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function parseDays(s: string): number[] {
  const out = new Set<number>();
  for (const part of s.split(",").map((x) => x.trim()).filter(Boolean)) {
    const [a, b] = part.split("-").map(Number);
    for (let d = a; d <= (b || a); d++) if (d >= 1 && d <= 7) out.add(d);
  }
  return [...out].sort();
}

async function at(path: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(`${AT}${path}`, { ...init, headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`AITuber ${init.method || "GET"} ${path} HTTP ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : {};
}
async function sb(path: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: SK, authorization: `Bearer ${SK}`, "content-type": "application/json", prefer: "return=representation", ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`Supabase ${path.split("?")[0]} HTTP ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}

async function pickVoice(): Promise<string> {
  if (env.AITUBER_VOICE_ID) return env.AITUBER_VOICE_ID;
  const r = await fetch(`${AT}/voices?accent=Indian&useCase=narration`);
  const v: any[] = r.ok ? await r.json() : [];
  const choice = v.find((x) => x.gender === "female") ?? v[0];
  console.log(`Voice: ${choice ? `${choice.name} (${choice.id})` : "AITuber default"}`);
  return choice?.id ?? "Adam";
}

async function waitFor(id: string, field: "status" | "exportStatus", minutes: number) {
  for (let i = 0; i < minutes * 6; i++) {
    const v = await at(`/videos/${id}`);
    if (v[field] === "completed") return v;
    if (v[field] === "failed") throw new Error(`AITuber ${field} failed: ${JSON.stringify(v).slice(0, 300)}`);
    await sleep(10_000);
  }
  throw new Error(`AITuber ${field} not done after ${minutes} minutes`);
}

async function makeDay(day: number, scenes: Scene[], voiceId: string): Promise<string> {
  const script = buildScript(scenes);
  const secs = Math.min(60, Math.max(15, totalSeconds(scenes)));
  console.log(`\nDay ${day}: ${scenes.length} scenes, about ${secs}s`);
  if (DRY) { console.log(script); return ""; }
  const g = await at("/videos/generate", { method: "POST", body: JSON.stringify({
    script, inputType: "script", voiceId, voiceSpeed: 1.0, mediaType: "images", aspectRatio: "9:16",
    imageQuality: QUALITY, imageStyleId: STYLE, captionsEnabled: true, captionStyleId: "classic", captionPosition: "center",
    expectedDurationSeconds: secs,
  }) });
  const id = g.videoId;
  console.log(`  generating ${id}`);
  await waitFor(id, "status", 15);
  await at("/exports", { method: "POST", body: JSON.stringify({ videoId: id, resolution: "1080p" }) });
  await waitFor(id, "exportStatus", 15);
  const dl = await at(`/exports/download?videoId=${id}`);
  const mp4 = await fetch(dl.url);                     // signed link lives ~2 minutes: fetch at once
  if (!mp4.ok) throw new Error(`download HTTP ${mp4.status}`);
  const bytes = new Uint8Array(await mp4.arrayBuffer());
  const path = `${BRAND}/aituber/${PLAN}-d${day}-${Date.now()}.mp4`;
  const up = await fetch(`${SB}/storage/v1/object/media/${path}`, {
    method: "POST", headers: { apikey: SK, authorization: `Bearer ${SK}`, "content-type": "video/mp4", "x-upsert": "true" }, body: bytes as unknown as BodyInit,
  });
  if (!up.ok) throw new Error(`storage upload HTTP ${up.status}: ${(await up.text()).slice(0, 200)}`);
  const url = `${SB}/storage/v1/object/public/media/${path}`;
  console.log(`  stored ${(bytes.length / 1e6).toFixed(1)} MB → ${url}`);
  return url;
}

async function main() {
  if (!SB || !SK) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
  if (!DRY && !KEY) throw new Error("AITUBER_API_KEY missing");
  if (!/^[0-9a-f-]{36}$/i.test(PLAN)) throw new Error("WEEK_PLAN_ID missing or invalid");
  if (!DRY) { const s = await at("/subscription"); console.log(`AITuber plan ${s.plan} (${s.status}), credits ${s.credits}`); }
  const rows: any[] = await sb(`content_items?week_plan_id=eq.${PLAN}&channel=eq.youtube&select=id,plan_day,status,meta,media_refs&order=plan_day`);
  const voiceId = DRY ? "dry" : await pickVoice();
  let made = 0, failed = 0;
  for (const r of rows.filter((x) => DAYS.includes(x.plan_day))) {
    if ((r.media_refs ?? []).some((m: any) => m.kind === "video") && env.REPLACE !== "true") { console.log(`Day ${r.plan_day}: already has a video, skipped`); continue; }
    if (["published", "rejected"].includes(r.status)) { console.log(`Day ${r.plan_day}: ${r.status}, skipped`); continue; }
    const scenes: Scene[] = r.meta?.scenes ?? [];
    if (!scenes.length) { console.log(`Day ${r.plan_day}: no scenes, skipped`); continue; }
    try {
      const url = await makeDay(r.plan_day, scenes, voiceId);
      if (!url) continue;
      const ref = [{ kind: "video", url, source: "aituber", attached_at: new Date().toISOString() }];
      await sb(`content_items?week_plan_id=eq.${PLAN}&plan_day=eq.${r.plan_day}&status=in.(needs_approval,approved,scheduled,failed)`, { method: "PATCH", body: JSON.stringify({ media_refs: ref }) });
      // A machine-made video is always watched first: the day's video posts wait for approval.
      await sb(`content_items?week_plan_id=eq.${PLAN}&plan_day=eq.${r.plan_day}&channel=in.(youtube,instagram,facebook)&status=in.(approved,scheduled,failed)`, { method: "PATCH", body: JSON.stringify({ status: "needs_approval", publish_attempts: 0, last_error: null }) });
      await sb(`week_plans?id=eq.${PLAN}`, { method: "PATCH", body: JSON.stringify({ status: "needs_approval", updated_at: new Date().toISOString() }) });
      made++;
    } catch (e) { failed++; console.error(`Day ${r.plan_day} FAILED: ${(e as Error).message}`); }
  }
  console.log(`\nDone: ${made} video(s) made, ${failed} failed.`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1]?.endsWith("make.ts")) main().catch((e) => { console.error(e); process.exit(1); });
