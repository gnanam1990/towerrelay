import { LimitError, parseLimitMinutes, type Grant, type GrantStatus } from "@/domain/grants";
import { formatWindow } from "@/domain/time";
import { authorize, type SessionContext } from "./auth";
import { withTransaction, type Sql } from "./db";
import { AppError, badRequest, forbidden, notFound } from "./errors";
import { findGrant, listGrants, updateGrantStatus } from "./grantStore";

export interface OwnGrant {
  readonly ref: string;
  readonly status: GrantStatus;
  readonly start: number;
  readonly window: string;
  readonly expiresAt: string | null;
}

export interface OwnConsent {
  readonly unitCode: string;
  readonly limitMinutes: number | null;
  readonly grants: readonly OwnGrant[];
}

export interface AccessReceipt {
  readonly ref: string;
  readonly status: GrantStatus;
  readonly start: number;
  readonly window: string;
}

export interface AccessOverviewRow {
  readonly ref: string;
  readonly unitCode: string;
  readonly status: GrantStatus;
  readonly window: string;
}

async function incidentScope(db: Sql, incidentId: string): Promise<{ buildingId: string; crew: string }> {
  const result = await db.query<{ building_id: string; crew: string }>("SELECT building_id, crew FROM incident WHERE id = $1", [incidentId]);
  const row = result.rows[0];
  if (!row) throw notFound();
  return { buildingId: row.building_id, crew: row.crew };
}

/** Residents only, scoped to their own building; returns the resident's unit. */
async function residentUnit(db: Sql, ctx: SessionContext, incidentId: string, action: "limit" | "access" | "read"): Promise<string> {
  authorize(ctx, await incidentScope(db, incidentId), action);
  const unit = ctx.membership.unitCode;
  if (ctx.membership.role !== "resident" || !unit) throw forbidden();
  return unit;
}

function windowOf(grant: Grant): string {
  return formatWindow([grant.start, grant.end]);
}

function isExpired(grant: Grant, now: Date): boolean {
  return grant.expiresAt !== null && new Date(grant.expiresAt).getTime() <= now.getTime();
}

/** Stores, changes or clears (null) the resident's private continuous-outage maximum. */
export async function setLimit(db: Sql, ctx: SessionContext, incidentId: string, value: unknown): Promise<{ minutes: number | null }> {
  const unit = await residentUnit(db, ctx, incidentId, "limit");
  let minutes: number | null;
  try {
    minutes = parseLimitMinutes(value);
  } catch (error) {
    if (error instanceof LimitError) throw badRequest(error.message);
    throw error;
  }
  await withTransaction(db, async (tx) => {
    if (minutes === null) {
      await tx.query("DELETE FROM limit_record WHERE incident_id = $1 AND unit_code = $2", [incidentId, unit]);
    } else {
      await tx.query(
        `INSERT INTO limit_record (incident_id, unit_code, minutes) VALUES ($1, $2, $3)
         ON CONFLICT (incident_id, unit_code) DO UPDATE SET minutes = EXCLUDED.minutes, changed_at = now()`,
        [incidentId, unit, minutes],
      );
    }
    await tx.query("INSERT INTO limit_history (incident_id, unit_code, minutes) VALUES ($1, $2, $3)", [incidentId, unit, minutes]);
  });
  return { minutes };
}

/** What a resident sees about their own home: their limit and their entry grants. Nothing about neighbours. */
export async function readOwnConsent(db: Sql, ctx: SessionContext, incidentId: string): Promise<OwnConsent> {
  const unit = await residentUnit(db, ctx, incidentId, "read");
  const limit = await db.query<{ minutes: number }>("SELECT minutes FROM limit_record WHERE incident_id = $1 AND unit_code = $2", [incidentId, unit]);
  const grants = await listGrants(db, incidentId, unit);
  return {
    unitCode: unit,
    limitMinutes: limit.rows[0]?.minutes ?? null,
    grants: grants.map((grant) => ({ ref: grant.ref, status: grant.status, start: grant.start, window: windowOf(grant), expiresAt: grant.expiresAt })),
  };
}

/** Grants or withdraws one exact entry window for the resident's own home. */
export async function setAccess(db: Sql, ctx: SessionContext, incidentId: string, ref: string, status: unknown, now: Date = new Date()): Promise<AccessReceipt> {
  const unit = await residentUnit(db, ctx, incidentId, "access");
  if (status !== "granted" && status !== "withdrawn") throw badRequest("Choose granted or withdrawn.");
  if (typeof ref !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(ref)) throw notFound();
  return withTransaction(db, async (tx) => {
    const grant = await findGrant(tx, incidentId, ref, { forUpdate: true });
    if (!grant || grant.unitCode !== unit) throw notFound();
    if (isExpired(grant, now)) throw new AppError("invalid_transition", "This access request has expired. Ask the manager for a new one.");
    await updateGrantStatus(tx, incidentId, ref, status);
    return { ref, status, start: grant.start, window: windowOf(grant) };
  });
}

/** Manager and crew view of access per home. Limits are never part of it. */
export async function readAccessOverview(db: Sql, ctx: SessionContext, incidentId: string): Promise<AccessOverviewRow[]> {
  authorize(ctx, await incidentScope(db, incidentId), "read");
  if (ctx.membership.role === "resident") throw forbidden();
  const grants = await listGrants(db, incidentId);
  return grants.map((grant) => ({ ref: grant.ref, unitCode: grant.unitCode, status: grant.status, window: windowOf(grant) }));
}
