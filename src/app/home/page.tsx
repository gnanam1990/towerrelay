import { HARBOR } from "@/server/seed";
import { HomeScreen } from "@/ui/HomeScreen";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <HomeScreen incidentId={HARBOR.incidentId} />;
}
