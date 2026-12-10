// Pending actions: one inbox for every brand and division (US-22). Oldest first.
import { loadPending } from "@/lib/pending";
import { Title } from "../ui";
import PendingActions from "../PendingActions";

export default async function PendingPage() {
  const rows = await loadPending(200);
  const approvals = rows.filter((r) => r.kind === "approval").length;
  const failed = rows.length - approvals;
  return (
    <>
      <Title eyebrow="All divisions · all brands" title="Pending" em="actions"
        sub={`${approvals} waiting for approval, ${failed} failed. Approve or reject in place; each click waits 10 seconds so you can undo.`} />
      <section className="card"><PendingActions rows={rows} /></section>
    </>
  );
}
