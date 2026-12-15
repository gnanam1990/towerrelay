import type { Sql } from "./db";
import { badRequest } from "./errors";

export interface BuildingInput {
  readonly id: string;
  readonly orgId: string;
  readonly orgName: string;
  readonly name: string;
  readonly zone: string;
  readonly units: readonly string[];
}

const UNIT_CODE = /^(\d{1,3})([A-Z])$/;

/** Splits a unit code such as "12B" into floor 12 and position B. */
export function parseUnitCode(code: string): { floor: number; position: string } {
  const match = UNIT_CODE.exec(code);
  if (!match?.[1] || !match[2]) throw badRequest(`Unknown unit code format: ${code}`);
  return { floor: Number(match[1]), position: match[2] };
}

/** Inserts a building with its organization and units. Duplicate unit codes are rejected. */
export async function createBuilding(db: Sql, input: BuildingInput): Promise<void> {
  if (new Set(input.units).size !== input.units.length) throw badRequest("Duplicate unit codes.");
  const parsed = input.units.map((code) => ({ code, ...parseUnitCode(code) }));
  await db.query("INSERT INTO organization (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", [input.orgId, input.orgName]);
  await db.query("INSERT INTO building (id, org_id, name, zone) VALUES ($1, $2, $3, $4)", [input.id, input.orgId, input.name, input.zone]);
  for (const unit of parsed) {
    await db.query("INSERT INTO unit (building_id, code, floor, position) VALUES ($1, $2, $3, $4)", [input.id, unit.code, unit.floor, unit.position]);
  }
}
