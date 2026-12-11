"use client";
// Business-unit switcher (US-24). Changing the select switches at once; the key remounts it so it always shows the active unit.
import type { BrandRow } from "@/lib/brand";

export default function UnitSwitch({ brands, current, core, action }: { brands: BrandRow[]; current: string; core: boolean; action: (f: FormData) => void }) {
  return (
    <form action={action} className="brand-switch">
      <label>Business unit
        <select key={current} name="brand" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
          {brands.map((b) => <option key={b.id} value={b.id} title={b.unit_label ?? b.name}>{b.is_core ? `${b.name} · Core` : b.name}{b.status !== "active" ? " (inactive)" : ""}</option>)}
        </select>
      </label>
      <noscript><button className="btn small-btn" type="submit">Switch</button></noscript>
      <span className={`unit-kind ${core ? "core" : "child"}`}>{core ? "Core · every module on" : `Child unit · ${(brands.find((b) => b.id === current)?.unit_label ?? "").split("·")[1]?.trim() || "configured per business line"}`}</span>
    </form>
  );
}
