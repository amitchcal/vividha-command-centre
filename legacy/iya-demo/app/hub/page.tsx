import { redirect } from "next/navigation";
import { isSignedIn } from "@/lib/auth";
import Hub from "./Hub";

export const dynamic = "force-dynamic";

export default async function HubPage() {
  if (!(await isSignedIn())) redirect("/login?next=hub");
  return <Hub />;
}
