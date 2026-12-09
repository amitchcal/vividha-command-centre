// POST /api/upload-url { name, type, size } -> a one-time signed URL so the browser uploads straight to
// Supabase Storage (bypasses Vercel's 4.5 MB request limit). Files land in media/<brand>/<yyyy-mm>/<name>.
import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { currentBrand } from "@/lib/brand";
import { cfg } from "@/lib/config";
import { db } from "@/lib/db";

const ALLOWED = new Set(["image/jpeg", "image/png", "video/mp4", "video/quicktime"]);
const MAX = 500 * 1024 * 1024; // matches the bucket limit

export async function POST(req: Request) {
  if (!(await isSignedIn())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { name, type, size } = (await req.json().catch(() => ({}))) as { name?: string; type?: string; size?: number };
  if (!type || !ALLOWED.has(type)) return NextResponse.json({ error: "Only JPG, PNG, MP4 and MOV files" }, { status: 400 });
  if (!size || size > MAX) return NextResponse.json({ error: "File must be under 500 MB" }, { status: 400 });

  const brand = await currentBrand();
  const ext = (String(name).match(/\.[a-z0-9]{2,5}$/i)?.[0] || "").toLowerCase();
  const stem = String(name || "file").replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";
  const month = new Date().toISOString().slice(0, 7);
  const path = `${brand}/${month}/${stem}-${Date.now().toString(36)}${ext}`;

  const { data, error } = await db().storage.from(cfg.mediaBucket).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: error?.message || "Could not create upload URL" }, { status: 500 });
  return NextResponse.json({ path, signedUrl: data.signedUrl, apikey: cfg.supabasePublishableKey });
}
