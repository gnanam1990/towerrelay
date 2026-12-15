import { HARBOR } from "@/server/seed";
import { ManagerScreen } from "@/ui/ManagerScreen";

export const dynamic = "force-dynamic";

export default function ManagerPage() {
  return <ManagerScreen incidentId={HARBOR.incidentId} />;
}
