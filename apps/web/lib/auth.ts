// Interim password gate (Phase 0). Replaced by Supabase Auth with the CEO role in Phase 1.
import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "crypto";
import { cfg } from "./config";

export const COOKIE = "vcc_auth";

export function passwordToken(password: string) {
  return createHash("sha256").update("vcc:" + password).digest("hex");
}

export async function isSignedIn() {
  if (!cfg.adminPassword) return process.env.NODE_ENV !== "production"; // never open in production
  const jar = await cookies();
  return safeEqual(jar.get(COOKIE)?.value || "", passwordToken(cfg.adminPassword));
}

// Checks the x-cc-secret header that n8n sends with every callback.
export function secretOk(header: string | null) {
  return !!cfg.sharedSecret && !!header && safeEqual(header, cfg.sharedSecret);
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
