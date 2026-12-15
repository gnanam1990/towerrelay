import { createHash } from "node:crypto";
import { ENTRY_MINUTES, grantFingerprint, type Grant, type GrantStatus } from "@/domain/grants";
import type { Sql } from "./db";
import { AppError } from "./errors";

export interface GrantRequest {
  readonly ref: string;
  readonly unitCode: string;
  readonly start: number;
}

interface GrantRow {
  ref: string;
  unit_code: string;
  service: string;
  crew: string;
  start_min: number;
  end_min: number;
  status: GrantStatus;
  expires_at: Date | null;
}

const COLUMNS = "ref, unit_code, service, crew, start_min, end_min, status, expires_at";

function toGrant(row: GrantRow): Grant {
  return {
    ref: row.ref,
    unitCode: row.unit_code,
    service: row.service,
    crew: row.crew,
    start: row.start_min,
    end: row.end_min,
    status: row.status,
    expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
  };
}

function scopeHash(fields: Omit<Grant, "ref" | "status" | "expiresAt">): string {
  return createHash("sha256").update(grantFingerprint(fields)).digest("hex");
}

/**
 * Records a "requested" grant for every entry an option needs. An existing reference is reused
 * only when it binds exactly the same unit, service, crew and interval; otherwise the option is refused.
 */
export async function requestGrants(
  db: Sql,
  incident: { id: string; service: string; crew: string; revision: number },
  requests: readonly GrantRequest[],
): Promise<void> {
  for (const request of requests) {
    const fields = { unitCode: request.unitCode, service: incident.service, crew: incident.crew, start: request.start, end: request.start + ENTRY_MINUTES };
    const hash = scopeHash(fields);
    const existing = await db.query<{ scope_hash: string }>("SELECT scope_hash FROM access_grant WHERE incident_id = $1 AND ref = $2", [incident.id, request.ref]);
    const current = existing.rows[0];
    if (current) {
      if (current.scope_hash !== hash) {
        throw new AppError("invalid_transition", "This grant reference already covers a different entry. A new time needs a new grant.", incident.revision);
      }
      continue;
    }
    await db.query(
      `INSERT INTO access_grant (incident_id, ref, unit_code, service, crew, start_min, end_min, scope_hash, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'requested')`,
      [incident.id, request.ref, fields.unitCode, fields.service, fields.crew, fields.start, fields.end, hash],
    );
  }
}

export async function listGrants(db: Sql, incidentId: string, unitCode?: string): Promise<Grant[]> {
  const result = unitCode
    ? await db.query<GrantRow>(`SELECT ${COLUMNS} FROM access_grant WHERE incident_id = $1 AND unit_code = $2 ORDER BY start_min, ref`, [incidentId, unitCode])
    : await db.query<GrantRow>(`SELECT ${COLUMNS} FROM access_grant WHERE incident_id = $1 ORDER BY unit_code, start_min, ref`, [incidentId]);
  return result.rows.map(toGrant);
}

export async function findGrant(db: Sql, incidentId: string, ref: string, options: { forUpdate?: boolean } = {}): Promise<Grant | null> {
  const lock = options.forUpdate ? " FOR UPDATE" : "";
  const result = await db.query<GrantRow>(`SELECT ${COLUMNS} FROM access_grant WHERE incident_id = $1 AND ref = $2${lock}`, [incidentId, ref]);
  const row = result.rows[0];
  return row ? toGrant(row) : null;
}

export async function updateGrantStatus(db: Sql, incidentId: string, ref: string, status: GrantStatus): Promise<void> {
  await db.query("UPDATE access_grant SET status = $3, changed_at = now() WHERE incident_id = $1 AND ref = $2", [incidentId, ref, status]);
}
