// Shown instead of a page when its module is switched off for the active unit (US-24).
import Link from "next/link";
import type { ModuleState } from "@/lib/modules";
import { Title } from "./ui";

export default function NextPhase({ m, unit }: { m: ModuleState; unit: string }) {
  return (
    <>
      <Title eyebrow="Next phase" title={m.label} em="is not switched on" sub={`for ${unit}.`} />
      <div className="card next-phase">
        <p><strong>What it does in the core:</strong> {m.summary}.</p>
        {m.note && <p><strong>Plan for this unit:</strong> {m.note.replace(/^Next phase:\s*/i, "")}.</p>}
        <p className="muted small">Every unit runs on the same core. Modules are switched on per business line when its flow is designed.</p>
        <Link href="/" className="btn">Back to Home</Link>
      </div>
    </>
  );
}
