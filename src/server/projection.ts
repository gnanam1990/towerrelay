import type { SessionContext } from "./auth";
import type { Sql } from "./db";
import { notFound } from "./errors";

export interface UnitEntry {
  readonly code: string;
  readonly floor: number;
  readonly position: string;
}

export interface UnitDirectory {
  readonly buildingName: string;
  readonly zone: string;
  readonly units: readonly UnitEntry[];
}

/**
 * Units a member may see in their building: every unit for managers and crew, only their
 * own unit for a resident. Another building is not found.
 */
export async function readUnitDirectory(db: Sql, ctx: SessionContext, buildingId: string): Promise<UnitDirectory> {
  const { membership } = ctx;
  if (membership.buildingId !== buildingId) throw notFound();
  const building = await db.query<{ name: string; zone: string }>("SELECT name, zone FROM building WHERE id = $1", [buildingId]);
  const row = building.rows[0];
  if (!row) throw notFound();
  const units =
    membership.role === "resident"
      ? await db.query<UnitEntry>("SELECT code, floor, position FROM unit WHERE building_id = $1 AND code = $2", [buildingId, membership.unitCode])
      : await db.query<UnitEntry>("SELECT code, floor, position FROM unit WHERE building_id = $1 ORDER BY floor, position", [buildingId]);
  return { buildingName: row.name, zone: row.zone, units: units.rows };
}
