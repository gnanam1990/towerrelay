import { notFound } from "next/navigation";
import { readEnv } from "@/server/env";
import { LabRenderer } from "@/ui/LabRenderer";

export const dynamic = "force-dynamic";

/** Demo-only renderer fixture used by the M00 smoke test. Absent outside demo mode. */
export default function LabPage() {
  if (readEnv().appMode !== "demo") notFound();
  return (
    <main id="main" className="page">
      <h1 className="title">Renderer fixture</h1>
      <p className="lede">A fixed OpenUI program rendered with host-supplied figures. Simulated data.</p>
      <LabRenderer />
    </main>
  );
}
