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
  let pending = 0;
  let reports = 0;
  try {
    [brands, divisions, modules] = await Promise.all([listBrands(), listDivisions(), loadModules(brand)]);
    divisions = divisions.filter((d) => canSeeDivision(user, d.id));
    // Pending actions across every brand and division: approvals waiting + failed publishes (US-22).
    // Counts cover every unit: Pending is the company-wide approval inbox; internal reports are counted separately (UX M2, M3).
    const [p, r, w] = await Promise.all([
      db().from("content_items").select("id", { count: "exact", head: true }).in("status", ["needs_approval", "failed"]).neq("channel", "internal").is("week_plan_id", null),
      db().from("content_items").select("id", { count: "exact", head: true }).eq("status", "needs_approval").eq("channel", "internal"),
      db().from("week_plans").select("id", { count: "exact", head: true }).eq("status", "needs_approval"),
    ]);
    pending = (p.count ?? 0) + (w.count ?? 0);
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
        {children}
      </main>
    </div>
  );
}
