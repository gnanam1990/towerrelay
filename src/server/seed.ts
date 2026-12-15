import type { PGlite } from "@electric-sql/pglite";
import harbor from "../../docs/build-pack/08-reference/fixtures/harbor.json";
import { createMembership, type Membership, type SessionContext } from "./auth";
import { createBuilding } from "./buildings";
import { createIncident, publishServiceMap, registerOption, type EntryRequirement, type OptionInput } from "./incidents";

/** Fixed identifiers of the synthetic Harbor House sandbox. */
export const HARBOR = {
  buildingId: "hh",
  incidentId: "inc-harbor-water",
  crew: harbor.crew,
  service: harbor.service,
  localDate: harbor.date,
  limitOwner: harbor.limitOwner,
  grantOwner: harbor.grantOwner,
} as const;

export interface FixtureOption {
  readonly id: string;
  readonly group: string;
  readonly windows: readonly (readonly number[])[];
  readonly verifiedReturnBetween: boolean;
  readonly initial: boolean;
  readonly requiredGrants: readonly string[];
}

/** Converts a fixture option into registration input. Grant "g960" covers entry at minute 960 for the grant owner. */
export function fixtureOptionInput(option: FixtureOption, grantOwner: string = HARBOR.grantOwner): OptionInput {
  const entries: EntryRequirement[] = option.requiredGrants.map((grantRef) => ({ grantRef, unitCode: grantOwner, start: Number(grantRef.slice(1)) }));
  return {
    id: option.id,
    group: option.group,
    mapVersion: harbor.mapVersion,
    windows: option.windows.map(([start, end]) => [Number(start), Number(end)] as const),
    verifiedReturnBetween: option.verifiedReturnBetween,
    entries,
  };
}

export function fixtureOption(id: string): FixtureOption {
  const option = harbor.options.find((candidate) => candidate.id === id);
  if (!option) throw new Error(`Unknown fixture option ${id}`);
  return option as FixtureOption;
}

function systemSession(membership: Membership): SessionContext {
  return { membership, sessionHash: "seed" };
}

export interface SeedResult {
  readonly incidentId: string;
  readonly manager: Membership;
  readonly crew: Membership;
  readonly residents: ReadonlyMap<string, Membership>;
}

/**
 * Seeds the synthetic Harbor House: 48 homes, a verified water map, memberships for the
 * manager, the crew and every home, and the water case with the three initial options.
 */
export async function seedHarbor(db: PGlite): Promise<SeedResult> {
  return db.transaction(async (tx) => {
    await createBuilding(tx, {
      id: HARBOR.buildingId,
      orgId: "org-harbor",
      orgName: "Harbor Homes (synthetic)",
      name: harbor.building,
      zone: harbor.zone,
      units: harbor.units,
    });
    await publishServiceMap(tx, {
      buildingId: HARBOR.buildingId,
      service: HARBOR.service,
      mapVersion: harbor.mapVersion,
      units: harbor.units,
      groups: harbor.groups,
      verifiedBy: "Facilities lead (synthetic)",
    });
    const manager = await createMembership(tx, { buildingId: HARBOR.buildingId, role: "manager" });
    const crew = await createMembership(tx, { buildingId: HARBOR.buildingId, role: "crew", crew: HARBOR.crew });
    const residents = new Map<string, Membership>();
    for (const unitCode of harbor.units) {
      residents.set(unitCode, await createMembership(tx, { buildingId: HARBOR.buildingId, role: "resident", unitCode }));
    }
    await createIncident(tx, systemSession(manager), {
      id: HARBOR.incidentId,
      service: HARBOR.service,
      mapVersion: harbor.mapVersion,
      crew: HARBOR.crew,
      title: "Planned water valve replacement",
      localDate: HARBOR.localDate,
      reportIds: [],
    });
    for (const option of harbor.options.filter((candidate) => candidate.initial)) {
      await registerOption(tx, systemSession(crew), HARBOR.incidentId, fixtureOptionInput(option as FixtureOption));
    }
    // 7B has already answered the initial entry requests in the synthetic story.
    await tx.query("UPDATE access_grant SET status = 'granted', changed_at = now() WHERE incident_id = $1 AND unit_code = $2", [HARBOR.incidentId, HARBOR.grantOwner]);
    await tx.query("UPDATE incident SET phase = 'Review', revision = revision + 1 WHERE id = $1", [HARBOR.incidentId]);
    return { incidentId: HARBOR.incidentId, manager, crew, residents };
  });
}
