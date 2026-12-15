import { appDb } from "@/server/app";
import { errorResponse, json, requireSession } from "@/server/http";
import { HARBOR } from "@/server/seed";

export const dynamic = "force-dynamic";

/** Who the seat is signed in as. */
export async function GET(request: Request) {
  try {
    const db = await appDb();
    const { membership } = await requireSession(db, request);
    return json({ role: membership.role, unitCode: membership.unitCode, incidentId: HARBOR.incidentId });
  } catch (error) {
    return errorResponse(error);
  }
}
