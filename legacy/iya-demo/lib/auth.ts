import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "crypto";
import { cfg } from "./config";

export const COOKIE = "cc_auth";

export function passwordToken(password: string) {
  return createHash("sha256").update("cc:" + password).digest("hex");
}

export async function isSignedIn() {
  if (!cfg.demoPassword) return true; // no password set = open (local development only)
  const jar = await cookies();
  return jar.get(COOKIE)?.value === passwordToken(cfg.demoPassword);
}

// Checks the x-demo-secret header that n8n sends with every callback.
export function secretOk(header: string | null) {
  if (!cfg.sharedSecret || !header) return false;
  const a = Buffer.from(header), b = Buffer.from(cfg.sharedSecret);
  return a.length === b.length && timingSafeEqual(a, b);
}
