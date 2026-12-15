import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Env } from "./env";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Today's date in the server's local timezone, as YYYY-MM-DD. */
export const todayLocal = (): string => new Date().toLocaleDateString("en-CA");

/** Reject anything that is not a real YYYY-MM-DD date (also blocks path traversal). */
export function assertDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new Error(`Invalid date "${date}". Expected YYYY-MM-DD.`);
  }
  return date;
}

export const outputRoot = (env: Env): string => (env.OUTPUT_DIR ? path.resolve(env.OUTPUT_DIR) : path.join(ROOT, "output"));
export const runDir = (env: Env, date: string): string => path.join(outputRoot(env), assertDate(date));
