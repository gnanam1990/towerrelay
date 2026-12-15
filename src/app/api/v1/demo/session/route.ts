import { appDb } from "@/server/app";
import { readEnv, requireDemoMode } from "@/server/env";
import { AppError } from "@/server/errors";
import { appOrigin, errorResponse, json, readJson } from "@/server/http";
import { demoSeat, seatSchema, slotForRole } from "@/server/seats";
import { HARBOR } from "@/server/seed";

export const dynamic = "force-dynamic";

/** Demo only: opens a seat in the synthetic sandbox through the real invite path. */
export async function POST(request: Request) {
  try {
    requireDemoMode(readEnv(), "Demo seats");
    const origin = request.headers.get("origin");
    if (origin !== new URL(request.url).origin && origin !== appOrigin()) throw new AppError("csrf", "This request did not come from TowerRelay.");
    const parsed = seatSchema.safeParse(await readJson(request));
    if (!parsed.success) throw new AppError("bad_request", "Choose manager, crew or a home.");
    const db = await appDb();
    const { membership, headers } = await demoSeat(db, request, parsed.data);
    return json({ seat: slotForRole(membership), unitCode: membership.unitCode, incidentId: HARBOR.incidentId }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
