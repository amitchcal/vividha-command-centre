import { NextResponse } from "next/server";
import { COOKIE, passwordToken } from "@/lib/auth";
import { cfg } from "@/lib/config";

const ALLOWED_NEXT = new Set(["health", "content", "channels", "media", "agents", "activity"]); // only internal pages, never an outside URL

export async function POST(req: Request) {
  const form = await req.formData();
  const ok = !!cfg.adminPassword && String(form.get("password") || "") === cfg.adminPassword;
  const n = String(form.get("next") || "");
  const target = ok ? (ALLOWED_NEXT.has(n) ? `/${n}` : "/") : "/login?error=1";
  const res = NextResponse.redirect(new URL(target, req.url), 303);
  if (ok) res.cookies.set(COOKIE, passwordToken(cfg.adminPassword), { httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 14, path: "/" });
  return res;
}
