// Phase 0 demo page: every dependency green, plus channel status per brand (US-05, US-06).
import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth";
import { db } from "@/lib/db";
import Brand from "../Brand";
import HealthBoard from "./HealthBoard";

export const dynamic = "force-dynamic";

type Channel = { brand_id: string; platform: string; status: string; quota_note: string | null; credential_name: string | null };

async function loadChannels(): Promise<{ channels: Channel[]; brands: { id: string; name: string; status: string }[]; error?: string }> {
  try {
    const [b, c] = await Promise.all([
      db().from("brands").select("id,name,status").order("n8n_folder"),
      db().from("channels").select("brand_id,platform,status,quota_note,credential_name").order("platform"),
    ]);
    if (b.error || c.error) return { channels: [], brands: [], error: (b.error || c.error)!.message };
    return { brands: b.data ?? [], channels: (c.data ?? []) as Channel[] };
  } catch (e) {
    return { channels: [], brands: [], error: e instanceof Error ? e.message : String(e) };
  }
}

export default async function HealthPage() {
  if (!(await isSignedIn())) redirect("/login?next=health");
  const { brands, channels, error } = await loadChannels();
  return (
    <main className="shell">
      <header className="top"><Brand sub="System health" /><form action="/api/logout" method="POST"><button className="btn ghost">Sign out</button></form></header>
      <div className="titleblock">
        <div className="eyebrow">Phase 0 · Foundations</div>
        <h1>System <em>health</em></h1>
        <p className="muted">Every service the Command Centre depends on. Phase 0 is done when the core rows are green.</p>
      </div>
      <HealthBoard />
      <section className="card" style={{ marginTop: 18 }}>
        <h2>Channels by brand</h2>
        {error && <p className="err">Could not read channels: {error}</p>}
        {brands.map((b) => (
          <div key={b.id} className="brand-block">
            <div className="row between"><strong>{b.name}</strong><span className={`pill ${b.status === "active" ? "ok" : ""}`}>{b.status}</span></div>
            <table className="tbl">
              <thead><tr><th>Platform</th><th>Status</th><th>n8n credential</th><th>Note</th></tr></thead>
              <tbody>
                {channels.filter((c) => c.brand_id === b.id).map((c) => (
                  <tr key={c.platform}>
                    <td>{c.platform}</td>
                    <td><span className={`dot s-${c.status}`} />{c.status.replace(/_/g, " ")}</td>
                    <td><code>{c.credential_name ?? "–"}</code></td>
                    <td className="muted small">{c.quota_note ?? ""}</td>
                  </tr>
                ))}
                {!channels.some((c) => c.brand_id === b.id) && <tr><td colSpan={4} className="muted small">Not configured yet (switched on in Phase 5).</td></tr>}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </main>
  );
}
