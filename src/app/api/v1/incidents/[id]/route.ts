import { appDb } from "@/server/app";
import { errorResponse, json, requireSession } from "@/server/http";
import { readProjection } from "@/server/projection";
import { incidentId, type IdParams } from "@/server/routes";

export const dynamic = "force-dynamic";

/** The authorized projection for the signed-in seat. */
export async function GET(request: Request, context: IdParams) {
  try {
    const db = await appDb();
    const ctx = await requireSession(db, request);
    return json(await readProjection(db, ctx, await incidentId(context)));
  } catch (error) {
    return errorResponse(error);
  }
}
