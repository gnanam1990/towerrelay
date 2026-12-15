import { HARBOR } from "@/server/seed";
import { CrewScreen } from "@/ui/CrewScreen";

export const dynamic = "force-dynamic";

export default function CrewPage() {
  return <CrewScreen incidentId={HARBOR.incidentId} />;
}
