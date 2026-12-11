// Who is signed in, and what they may see and approve (US-25).
// Today the single password gate signs in as the CEO. Department heads get their own logins with Supabase Auth later;
// every check below already reads the role, so pages and actions will not change when that happens.
export type Role = "ceo" | "division_head";
export type SessionUser = { name: string; role: Role; division_id: string | null; brand_ids: string[] | null };

export async function currentUser(): Promise<SessionUser> {
  return { name: "CEO", role: "ceo", division_id: null, brand_ids: null };
}

export const canSeeDivision = (u: SessionUser, division: string) => u.role === "ceo" || u.division_id === division;
export const canApproveDivision = (u: SessionUser, division: string) => u.role === "ceo" || u.division_id === division;
export const canSeeBrand = (u: SessionUser, brand: string) => !u.brand_ids || u.brand_ids.includes(brand);
export const roleLabel = (u: SessionUser) => (u.role === "ceo" ? "CEO · full access" : `Head of ${u.division_id} · own department`);
