// Command Centre shell: sign-in gate, sidebar (divisions), brand switcher. Every page under (cc) renders inside it.
import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth";
import { currentBrand, listBrands, type BrandRow } from "@/lib/brand";
import Brand from "../Brand";
import Nav, { type NavDivision } from "./Nav";
import UnitSwitch from "./UnitSwitch";
import { db } from "@/lib/db";
import { listDivisions } from "@/lib/divisions";
import { loadModules, type ModuleState } from "@/lib/modules";
import { canSeeDivision, currentUser, roleLabel } from "@/lib/session";
import { pendingCount } from "@/lib/pending";
import Link from "next/link";
import { switchBrand } from "./actions";

export const dynamic = "force-dynamic";

export default async function CcLayout({ children }: { children: React.ReactNode }) {
  if (!(await isSignedIn())) redirect("/login");
  const brand = await currentBrand();
  let brands: BrandRow[] = [];
  let dbError = "";
  let divisions: NavDivision[] = [];
  let modules: ModuleState[] = [];
  const user = await currentUser();
  let pending = 0, approvals = 0, failed = 0;
  let reports = 0;
  try {
    [brands, divisions, modules] = await Promise.all([listBrands(), listDivisions(), loadModules(brand)]);
    divisions = divisions.filter((d) => canSeeDivision(user, d.id));
    // Pending actions across every brand and division: approvals waiting + failed publishes (US-22).
    // Counts cover every unit: Pending is the company-wide approval inbox; internal reports are counted separately (UX M2, M3).
    // Same source as the Pending page (week items sent back for approval and Sales drafts included), so the numbers always agree.
    const [p, r] = await Promise.all([
      pendingCount(),
      db().from("content_items").select("id", { count: "exact", head: true }).eq("status", "needs_approval").eq("channel", "internal"),
    ]);
    pending = p.approvals + p.failed;
    approvals = p.approvals;
    failed = p.failed;
    reports = r.count ?? 0;
  } catch (e) { dbError = e instanceof Error ? e.message : String(e); }

  const core = brands.find((b) => b.id === brand)?.is_core ?? false;

  return (
    <div className="cc">
      <aside className="side">
        <Brand sub="Command Centre" />
        <UnitSwitch brands={brands} current={brand} core={core} action={switchBrand} />
        <Nav divisions={divisions} modules={modules} pending={pending} reports={reports} />
        <form action="/api/logout" method="POST" className="side-foot"><span className="muted small">{roleLabel(user)}</span><button className="btn ghost">Sign out</button></form>
      </aside>
      <main className="main">
        {dbError && <p className="card err">Database not reachable: {dbError}. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.</p>}
        {pending > 0 && (
          // Blinks on every page until nothing is waiting for the CEO (CEO, 23 Dec). Stops blinking for people who turn motion off.
          <Link href="/pending" className="pending-banner" role="status" aria-live="polite">
            <span className="pending-dot" aria-hidden="true" />
            <strong>{approvals ? `${approvals} waiting for your approval` : ""}{approvals && failed ? " · " : ""}{failed ? `${failed} failed post${failed > 1 ? "s" : ""}` : ""}</strong>
            <span className="pending-cta">Review now →</span>
          </Link>
        )}
        {children}
      </main>
    </div>
  );
}
