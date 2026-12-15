import { z } from "zod/v4";
import { appDb } from "@/server/app";
import { AppError } from "@/server/errors";
import { appOrigin, clientKey, errorResponse, json, readJson, requireSameOrigin, throttle } from "@/server/http";
import { openSeat, slotForRole } from "@/server/seats";

export const dynamic = "force-dynamic";

const body = z.object({ token: z.string().min(16).max(128) }).strict();

/** Redeems a one-time invite link into a session for its seat. */
export async function POST(request: Request) {
  try {
    requireSameOrigin(request, appOrigin());
    throttle(clientKey(request, "invite"), 10);
    const parsed = body.safeParse(await readJson(request));
    if (!parsed.success) throw new AppError("invite_invalid", "This link is not valid. Ask for a new one.");
    const db = await appDb();
    const { membership, headers } = await openSeat(db, request, parsed.data.token);
    return json({ seat: slotForRole(membership), unitCode: membership.unitCode }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
