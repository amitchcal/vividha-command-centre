// Module switches per business unit (US-24). The core unit has every module; child units switch some off ("Next phase").
import { db } from "./db";

export type ModuleState = { key: string; label: string; href: string; division_id: string | null; enabled: boolean; note: string | null; summary: string };

export async function loadModules(brand: string): Promise<ModuleState[]> {
  const [{ data: mods, error }, { data: sw }, { data: b }] = await Promise.all([
    db().from("modules").select("key,label,href,division_id,sort,summary").order("sort"),
    db().from("brand_modules").select("module_key,enabled,note").eq("brand_id", brand),
    db().from("brands").select("is_core").eq("id", brand).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  const core = !!b?.is_core;
  const byKey = Object.fromEntries((sw ?? []).map((r) => [r.module_key, r]));
  return (mods ?? []).map((m) => ({
    key: m.key, label: m.label, href: m.href, division_id: m.division_id, summary: m.summary,
    enabled: core || byKey[m.key]?.enabled !== false,
    note: core ? null : byKey[m.key]?.note ?? null,
  }));
}

export async function moduleState(brand: string, key: string): Promise<ModuleState | undefined> {
  return (await loadModules(brand)).find((m) => m.key === key);
}
