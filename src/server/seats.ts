import { z } from "zod/v4";
import { issueInvite, redeemInvite, type Membership } from "./auth";
import type { Sql } from "./db";
import { AppError, notFound } from "./errors";
import { CSRF_COOKIE, SESSION_TTL_SECONDS, SLOTS, cookieAttributes, newCsrfToken, sessionCookie, type Slot } from "./http";
import { HARBOR } from "./seed";

export const seatSchema = z
  .object({
    seat: z.enum(SLOTS),
    unit: z
      .string()
      .regex(/^\d{1,2}[A-Z]$/)
      .optional(),
  })
  .strict();

export type SeatRequest = z.infer<typeof seatSchema>;

/** Finds the synthetic membership for a demo seat. */
export async function demoMembershipId(db: Sql, request: SeatRequest): Promise<string> {
  const query =
    request.seat === "manager"
      ? db.query<{ id: string }>("SELECT id FROM membership WHERE building_id = $1 AND role = 'manager' AND revoked_at IS NULL ORDER BY created_at LIMIT 1", [HARBOR.buildingId])
      : request.seat === "crew"
        ? db.query<{ id: string }>("SELECT id FROM membership WHERE building_id = $1 AND role = 'crew' AND crew = $2 AND revoked_at IS NULL ORDER BY created_at LIMIT 1", [HARBOR.buildingId, HARBOR.crew])
        : db.query<{ id: string }>("SELECT id FROM membership WHERE building_id = $1 AND role = 'resident' AND unit_code = $2 AND revoked_at IS NULL ORDER BY created_at LIMIT 1", [
            HARBOR.buildingId,
            request.unit ?? HARBOR.limitOwner,
          ]);
  const row = (await query).rows[0];
  if (!row) throw notFound();
  return row.id;
}

export function slotForRole(membership: Membership): Slot {
  return membership.role === "resident" ? "home" : membership.role;
}

/** Redeems an invite into a seat cookie. The token is single use; only its hash is stored. */
export async function openSeat(db: Sql, request: Request, token: string, expectedSlot?: Slot): Promise<{ membership: Membership; headers: Headers }> {
  const { sessionToken, membership } = await redeemInvite(db, token);
  const slot = slotForRole(membership);
  if (expectedSlot && expectedSlot !== slot) throw new AppError("invite_invalid", "This link is for another seat.");
  const headers = new Headers();
  headers.append("Set-Cookie", `${sessionCookie(slot)}=${sessionToken}; ${cookieAttributes(request, { httpOnly: true, maxAge: SESSION_TTL_SECONDS })}`);
  if (!(request.headers.get("cookie") ?? "").includes(`${CSRF_COOKIE}=`)) {
    headers.append("Set-Cookie", `${CSRF_COOKIE}=${newCsrfToken()}; ${cookieAttributes(request, { httpOnly: false, maxAge: SESSION_TTL_SECONDS })}`);
  }
  return { membership, headers };
}

export async function demoSeat(db: Sql, request: Request, seat: SeatRequest): Promise<{ membership: Membership; headers: Headers }> {
  const membershipId = await demoMembershipId(db, seat);
  const invite = await issueInvite(db, membershipId, { ttlSeconds: 60 });
  return openSeat(db, request, invite.token, seat.seat);
}
