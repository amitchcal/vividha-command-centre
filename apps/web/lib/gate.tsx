// Page guard: returns the "Next phase" panel when a module is off for the active unit, otherwise null.
import NextPhase from "@/app/(cc)/NextPhase";
import { currentBrand } from "./brand";
import { db } from "./db";
import { moduleState } from "./modules";

export async function gate(key: string) {
  const brand = await currentBrand();
  const m = await moduleState(brand, key);
  if (!m || m.enabled) return null;
  const { data } = await db().from("brands").select("name,unit_label").eq("id", brand).maybeSingle();
  return <NextPhase m={m} unit={data?.unit_label || data?.name || brand} />;
}
