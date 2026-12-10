// Command Centre shell: sign-in gate, sidebar (divisions), brand switcher. Every page under (cc) renders inside it.
import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth";
import { currentBrand, listBrands, type BrandRow } from "@/lib/brand";
import Brand from "../Brand";
import Nav, { type NavDivision } from "./Nav";
import { db } from "@/lib/db";
import { listDivisions } from "@/lib/divisions";
import { switchBrand } from "./actions";

export const dynamic = "force-dynamic";

export default async function CcLayout({ children }: { children: React.ReactNode }) {
  if (!(await isSignedIn())) redirect("/login");
  const brand = await currentBrand();
  let brands: BrandRow[] = [];
  let dbError = "";
  let divisions: NavDivision[] = [];
  let pending = 0;
  try {
    [brands, divisions] = await Promise.all([listBrands(), listDivisions()]);
    // Pending actions across every brand and division: approvals waiting + failed publishes (US-22).
    const { count } = await db().from("content_items").select("id", { count: "exact", head: true }).in("status", ["needs_approval", "failed"]);
    pending = count ?? 0;
  } catch (e) { dbError = e instanceof Error ? e.message : String(e); }

  return (
    <div className="cc">
      <aside className="side">
        <Brand sub="Command Centre" />
        <form action={switchBrand} className="brand-switch">
          <label>Brand
            <select name="brand" defaultValue={brand}>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}{b.status !== "active" ? " (inactive)" : ""}</option>)}
            </select>
          </label>
          <button className="btn small-btn" type="submit">Switch</button>
        </form>
        <Nav divisions={divisions} pending={pending} />
        <form action="/api/logout" method="POST" className="side-foot"><button className="btn ghost">Sign out</button></form>
      </aside>
      <main className="main">
        {dbError && <p className="card err">Database not reachable: {dbError}. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.</p>}
        {children}
      </main>
    </div>
  );
}
