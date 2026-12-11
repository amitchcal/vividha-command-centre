// Active brand for the session (US-06). Stored in a cookie; every query filters on it.
import { cookies } from "next/headers";
import { cfg } from "./config";
import { db } from "./db";

export const BRAND_COOKIE = "vcc_brand";

export type BrandRow = { id: string; name: string; status: string; domain: string | null; is_core: boolean; unit_label: string | null };

export async function listBrands(): Promise<BrandRow[]> {
  const { data, error } = await db().from("brands").select("id,name,status,domain,is_core,unit_label").order("is_core", { ascending: false }).order("n8n_folder");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function currentBrand(): Promise<string> {
  const jar = await cookies();
  const v = jar.get(BRAND_COOKIE)?.value || cfg.defaultBrand;
  return /^[a-z0-9_]+$/.test(v) ? v : cfg.defaultBrand;
}
