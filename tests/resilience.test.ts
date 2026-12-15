import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMembership, type SessionContext } from "@/server/auth";
import { createBuilding } from "@/server/buildings";
import { executeCommand } from "@/server/commands";
import { createDb } from "@/server/db";
import { readProjection } from "@/server/projection";
import { HARBOR, seedHarbor, type SeedResult } from "@/server/seed";

/** Nearest-rank percentile of a sample in milliseconds. */
function percentile(samples: readonly number[], p: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

describe("resilience", () => {
  let db: PGlite;
  let seed: SeedResult;
  const home = (unit: string): SessionContext => {
    const membership = seed.residents.get(unit);
    if (!membership) throw new Error(unit);
    return { membership, sessionHash: `test-${unit}` };
  };
  const manager = (): SessionContext => ({ membership: seed.manager, sessionHash: "test-manager" });

  beforeEach(async () => {
    db = await createDb();
    seed = await seedHarbor(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it("stays consistent across 50 revisions, keeps a gapless audit with no private values, and stays fast", async () => {
    const start = (await readProjection(db, manager(), HARBOR.incidentId)).incident.revision;
    const timings: number[] = [];
    for (let step = 0; step < 50; step += 1) {
      const minutes = step % 2 === 0 ? 60 : 120;
      const began = performance.now();
      await executeCommand(db, home("5B"), HARBOR.incidentId, { kind: "limit", expectedRevision: start + step, minutes }, `fifty-${step}`);
      timings.push(performance.now() - began);
    }
    const view = await readProjection(db, manager(), HARBOR.incidentId);
    expect(view.incident.revision).toBe(start + 50);
    expect(view.plan.recommended).toBe("ONE");

    const events = await db.query<{ revision: number; kind: string; actor_role: string; phase: string }>(
      "SELECT revision, kind, actor_role, phase FROM incident_event WHERE incident_id = $1 ORDER BY seq",
      [HARBOR.incidentId],
    );
    expect(events.rows.map((row) => row.revision)).toEqual(Array.from({ length: 50 }, (_, index) => start + index + 1));
    const audit = JSON.stringify(events.rows);
    expect(audit).not.toMatch(/5B|\b60\b|\b120\b|minutes/);
    expect(new Set(events.rows.map((row) => row.actor_role))).toEqual(new Set(["resident"]));

    // A generous bound for an in-memory database on a laptop; measured figures are recorded in PROVEN.
    expect(percentile(timings, 95)).toBeLessThan(500);
  });

  it("hides one building's case from another building's manager, including writes", async () => {
    await createBuilding(db, { id: "qc", orgId: "org-quay", orgName: "Quay Living (synthetic)", name: "Quay Court", zone: "Asia/Kolkata", units: ["5B"] });
    const other: SessionContext = { membership: await createMembership(db, { buildingId: "qc", role: "manager" }), sessionHash: "test-qc" };
    await expect(readProjection(db, other, HARBOR.incidentId)).rejects.toMatchObject({ status: 404 });
    await expect(executeCommand(db, other, HARBOR.incidentId, { kind: "approve", expectedRevision: 0, optionId: "ONE", mapVersion: 1 }, "qc-1")).rejects.toMatchObject({
      status: 404,
    });
  });

  it("keeps every role's payload inside its boundary after private answers are recorded", async () => {
    const revision = async () => (await readProjection(db, manager(), HARBOR.incidentId)).incident.revision;
    await executeCommand(db, home("9B"), HARBOR.incidentId, { kind: "limit", expectedRevision: await revision(), minutes: 105 }, "snap-1");
    await executeCommand(db, manager(), HARBOR.incidentId, { kind: "approve", expectedRevision: await revision(), optionId: "SPLIT", mapVersion: 1 }, "snap-2");
    await executeCommand(db, home("7B"), HARBOR.incidentId, { kind: "access", expectedRevision: await revision(), grantRef: "g840", status: "withdrawn" }, "snap-3");
    const crewCtx: SessionContext = { membership: seed.crew, sessionHash: "test-crew" };

    const resident = JSON.stringify(await readProjection(db, home("5B"), HARBOR.incidentId));
    expect(resident).not.toMatch(/9B|7B|105|withdrawn/);
    const technician = JSON.stringify(await readProjection(db, crewCtx, HARBOR.incidentId));
    // Aggregate plan figures such as householdMinutes are allowed; the private figure and limit fields are not.
    expect(technician).not.toMatch(/\b105\b|limitMinutes|"limit"/);
    const managerView = JSON.stringify(await readProjection(db, manager(), HARBOR.incidentId));
    expect(managerView).not.toContain("105");
  });

  it("replays a retried write after a dropped response without a second event", async () => {
    const revision = (await readProjection(db, manager(), HARBOR.incidentId)).incident.revision;
    const body = { kind: "limit", expectedRevision: revision, minutes: 60 };
    const first = await executeCommand(db, home("5B"), HARBOR.incidentId, body, "lost-response");
    const replay = await executeCommand(db, home("5B"), HARBOR.incidentId, body, "lost-response");
    expect(replay).toEqual(first);
    const count = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM incident_event WHERE incident_id = $1", [HARBOR.incidentId]);
    expect(count.rows[0]?.n).toBe(1);
  });
});
