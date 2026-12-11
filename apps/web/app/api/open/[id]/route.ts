// Opens any unit's item from a company-wide list (Pending actions, Reports): switches the unit to the item's own, then shows it.
import { NextResponse } from "next/server";
import { isSignedIn } from "@/lib/auth";
import { BRAND_COOKIE } from "@/lib/brand";
import { db } from "@/lib/db";
import { canSeeBrand, currentUser } from "@/lib/session";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) return NextResponse.redirect(new URL("/login", req.url));
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.redirect(new URL("/pending", req.url));
  const { data } = await db().from("content_items").select("brand_id").eq("id", id).maybeSingle();
  if (!data || !canSeeBrand(await currentUser(), data.brand_id)) return NextResponse.redirect(new URL("/pending", req.url));
  const res = NextResponse.redirect(new URL(`/content/${id}`, req.url));
  res.cookies.set(BRAND_COOKIE, data.brand_id, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
