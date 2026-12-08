import { NextResponse } from "next/server";
import { COOKIE, passwordToken } from "@/lib/auth";
import { cfg } from "@/lib/config";

export async function POST(req: Request) {
  const form = await req.formData();
  const ok = cfg.demoPassword && String(form.get("password") || "") === cfg.demoPassword;
  const next = String(form.get("next") || "") === "hub" ? "/hub" : "/";
  const res = NextResponse.redirect(new URL(ok ? next : "/login?error=1", req.url), 303);
  if (ok) res.cookies.set(COOKIE, passwordToken(cfg.demoPassword), { httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 14, path: "/" });
  return res;
}
