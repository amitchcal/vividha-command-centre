// Command Centre shell: sign-in gate, sidebar, brand switcher. Every page under (cc) renders inside it.
import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth";
import { currentBrand, listBrands, type BrandRow } from "@/lib/brand";
import Brand from "../Brand";
import Nav from "./Nav";
import { switchBrand } from "./actions";

export const dynamic = "force-dynamic";

export default async function CcLayout({ children }: { children: React.ReactNode }) {
  if (!(await isSignedIn())) redirect("/login");
  const brand = await currentBrand();
  let brands: BrandRow[] = [];
  let dbError = "";
  try { brands = await listBrands(); } catch (e) { dbError = e instanceof Error ? e.message : String(e); }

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
        <Nav />
        <form action="/api/logout" method="POST" className="side-foot"><button className="btn ghost">Sign out</button></form>
      </aside>
      <main className="main">
        {dbError && <p className="card err">Database not reachable: {dbError}. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.</p>}
        {children}
      </main>
    </div>
  );
}
