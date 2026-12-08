// Phase 0: home goes to the health page. Phase 1 replaces this with the CEO Home (KPIs, queue, goal box).
import { redirect } from "next/navigation";
export default function Home() { redirect("/health"); }
