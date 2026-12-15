import { appDb } from "@/server/app";
import { readEnv, requireDemoMode } from "@/server/env";
import { AppError } from "@/server/errors";
import { appOrigin, clientKey, errorResponse, json, readJson, requireSameOrigin, throttle } from "@/server/http";
import { demoSeat, seatSchema, slotForRole } from "@/server/seats";
import { HARBOR } from "@/server/seed";

export const dynamic = "force-dynamic";

/** Demo only: opens a seat in the synthetic sandbox through the real invite path. */
export async function POST(request: Request) {
  try {
    requireDemoMode(readEnv(), "Demo seats");
    requireSameOrigin(request, appOrigin());
    // One shared bucket without a trusted proxy (D14), sized for a room of people trying the demo.
    throttle(clientKey(request, "seat"), 120);
    const parsed = seatSchema.safeParse(await readJson(request));
    if (!parsed.success) throw new AppError("bad_request", "Choose manager, crew or a home.");
    const db = await appDb();
    const { membership, headers } = await demoSeat(db, request, parsed.data);
    return json({ seat: slotForRole(membership), unitCode: membership.unitCode, incidentId: HARBOR.incidentId }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
