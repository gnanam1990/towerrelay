import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SessionContext } from "@/server/auth";
import { executeCommand, type Receipt } from "@/server/commands";
import { createDb } from "@/server/db";
import { subscribe } from "@/server/events";
import { readProjection } from "@/server/projection";
import { fixtureOption, fixtureOptionInput, HARBOR, seedHarbor, type SeedResult } from "@/server/seed";

describe("coordination", () => {
  let db: PGlite;
  let seed: SeedResult;
  let keyCounter = 0;
  const key = () => `key-${++keyCounter}`;

  const home = (unit: string): SessionContext => {
    const membership = seed.residents.get(unit);
    if (!membership) throw new Error(unit);
    return { membership, sessionHash: `test-${unit}` };
  };
  const manager = (): SessionContext => ({ membership: seed.manager, sessionHash: "test-manager" });
  const crew = (): SessionContext => ({ membership: seed.crew, sessionHash: "test-crew" });
  const revision = async () => (await db.query<{ revision: number }>("SELECT revision FROM incident WHERE id = $1", [HARBOR.incidentId])).rows[0]?.revision ?? -1;
  const phase = async () => (await db.query<{ phase: string }>("SELECT phase FROM incident WHERE id = $1", [HARBOR.incidentId])).rows[0]?.phase;
  const run = async (ctx: SessionContext, body: Record<string, unknown>, idempotencyKey = key()): Promise<Receipt> =>
    executeCommand(db, ctx, HARBOR.incidentId, body, idempotencyKey);

  beforeEach(async () => {
    db = await createDb();
    seed = await seedHarbor(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it("recomputes after a private limit and moves the recommendation to SPLIT", async () => {
    const before = await revision();
    const receipt = await run(home("5B"), { kind: "limit", expectedRevision: before, minutes: 60 });
    expect(receipt).toMatchObject({ incidentId: HARBOR.incidentId, revision: before + 1, phase: "Review" });
    const view = await readProjection(db, manager(), HARBOR.incidentId);
    expect(view.plan.recommended).toBe("SPLIT");
    expect(JSON.stringify(view)).not.toMatch(/limitMinutes|[^0-9]60[^0-9]/);
  });

  it("blocks the case when no authorized plan fits", async () => {
    const receipt = await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 40 });
    expect(receipt.phase).toBe("Blocked");
    const view = await readProjection(db, manager(), HARBOR.incidentId);
    expect(view.plan.recommended).toBeNull();
    expect(view.plan.rejections).toMatchObject({ cap_exceeded: 3 });
  });

  it("returns the original receipt for an exact retry and records one event", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 });
    const body = { kind: "approve", expectedRevision: await revision(), optionId: "SPLIT", mapVersion: 1 };
    const first = await run(manager(), body, "approve-1");
    const again = await run(manager(), body, "approve-1");
    expect(again).toEqual(first);
    const events = await db.query("SELECT 1 FROM incident_event WHERE incident_id = $1 AND kind = 'approve'", [HARBOR.incidentId]);
    expect(events.rows).toHaveLength(1);
    const notices = await db.query("SELECT 1 FROM notice WHERE incident_id = $1", [HARBOR.incidentId]);
    expect(notices.rows).toHaveLength(12);
  });

  it("refuses a reused key with a different body", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 }, "same");
    await expect(run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 45 }, "same")).rejects.toMatchObject({ status: 409, code: "idempotency_mismatch" });
  });

  it("refuses a stale revision and reports the current one", async () => {
    const current = await revision();
    await expect(run(home("5B"), { kind: "limit", expectedRevision: current - 1, minutes: 60 })).rejects.toMatchObject({ status: 409, currentRevision: current });
  });

  it("rejects unknown fields and wrong kinds", async () => {
    const current = await revision();
    await expect(run(home("5B"), { kind: "limit", expectedRevision: current, minutes: 60, unit: "7B" })).rejects.toMatchObject({ status: 400 });
    await expect(run(home("5B"), { kind: "erase", expectedRevision: current })).rejects.toMatchObject({ status: 400 });
  });

  it("refuses approval of an infeasible plan", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 });
    await expect(run(manager(), { kind: "approve", expectedRevision: await revision(), optionId: "ONE", mapVersion: 1 })).rejects.toMatchObject({ status: 422 });
  });

  it("lets only the manager approve", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 });
    await expect(run(home("5B"), { kind: "approve", expectedRevision: await revision(), optionId: "SPLIT", mapVersion: 1 })).rejects.toMatchObject({ status: 403 });
  });

  it("lets exactly one of a racing approval and withdrawal win", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 });
    const current = await revision();
    const results = await Promise.allSettled([
      run(manager(), { kind: "approve", expectedRevision: current, optionId: "SPLIT", mapVersion: 1 }),
      run(home("7B"), { kind: "access", expectedRevision: current, grantRef: "g840", status: "withdrawn" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
  });

  it("supersedes an approval on withdrawal, then approves LATE with a fresh grant", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 });
    const approvedAt = await revision();
    await run(manager(), { kind: "approve", expectedRevision: approvedAt, optionId: "SPLIT", mapVersion: 1 });
    expect(await phase()).toBe("Approved");

    const withdrawal = await run(home("7B"), { kind: "access", expectedRevision: await revision(), grantRef: "g840", status: "withdrawn" });
    expect(withdrawal.phase).toBe("Blocked");
    const superseded = await db.query<{ superseded_at: Date | null }>("SELECT superseded_at FROM approval WHERE incident_id = $1", [HARBOR.incidentId]);
    expect(superseded.rows[0]?.superseded_at).not.toBeNull();

    await expect(run(manager(), { kind: "approve", expectedRevision: approvedAt + 1, optionId: "SPLIT", mapVersion: 1 })).rejects.toMatchObject({ status: 409 });
    await expect(run(manager(), { kind: "approve", expectedRevision: await revision(), optionId: "SPLIT", mapVersion: 1 })).rejects.toMatchObject({ status: 422 });

    await run(crew(), { kind: "option", expectedRevision: await revision(), option: fixtureOptionInput(fixtureOption("LATE")) });
    await run(home("7B"), { kind: "access", expectedRevision: await revision(), grantRef: "g960", status: "granted" });
    const late = await run(manager(), { kind: "approve", expectedRevision: await revision(), optionId: "LATE", mapVersion: 1 });
    expect(late.phase).toBe("Approved");

    const grants = await db.query<{ ref: string; status: string }>("SELECT ref, status FROM access_grant WHERE incident_id = $1 ORDER BY ref", [HARBOR.incidentId]);
    expect(Object.fromEntries(grants.rows.map((row) => [row.ref, row.status]))).toMatchObject({ g600: "granted", g840: "withdrawn", g960: "granted" });
    const notices = await db.query<{ kind: string; n: number }>("SELECT kind, count(*)::int AS n FROM notice WHERE incident_id = $1 GROUP BY kind ORDER BY kind", [HARBOR.incidentId]);
    expect(Object.fromEntries(notices.rows.map((row) => [row.kind, row.n]))).toEqual({ cancelled: 12, changed: 12, planned: 12 });
  });

  it("publishes one revision event per committed command and none for a retry", async () => {
    const seen: number[] = [];
    const unsubscribe = subscribe(HARBOR.incidentId, (event) => seen.push(event.revision));
    const body = { kind: "limit", expectedRevision: await revision(), minutes: 60 };
    await run(home("5B"), body, "evt");
    await run(home("5B"), body, "evt");
    await expect(run(home("5B"), { kind: "limit", expectedRevision: 0, minutes: 50 })).rejects.toBeTruthy();
    unsubscribe();
    expect(seen).toEqual([body.expectedRevision + 1]);
  });

  it("hides rejection reasons from the crew so limits cannot be probed", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 });
    const view = await readProjection(db, crew(), HARBOR.incidentId);
    expect(view.plan.rejections).toEqual({});
    expect(JSON.stringify(view.plan.choices)).not.toMatch(/limit/i);
    const managerView = await readProjection(db, manager(), HARBOR.incidentId);
    expect(managerView.plan.rejections).toMatchObject({ cap_exceeded: 2 });
  });

  it("caps the number of options a crew can register on one case", async () => {
    const late = fixtureOptionInput(fixtureOption("LATE"));
    for (let index = 0; index < 3; index++) {
      await run(crew(), { kind: "option", expectedRevision: await revision(), option: { ...late, id: `PROBE${index}`, entries: [] } });
    }
    await expect(run(crew(), { kind: "option", expectedRevision: await revision(), option: { ...late, id: "PROBE9", entries: [] } })).rejects.toMatchObject({ status: 409 });
  });

  it("projects only the resident's own home", async () => {
    await run(home("5B"), { kind: "limit", expectedRevision: await revision(), minutes: 60 });
    const own = await readProjection(db, home("5B"), HARBOR.incidentId);
    expect(own.home).toMatchObject({ unitCode: "5B", limitMinutes: 60, affected: true });
    expect(own.home?.windows).toEqual([]);
    expect(own.plan.choices).toEqual([]);
    await run(manager(), { kind: "approve", expectedRevision: await revision(), optionId: "SPLIT", mapVersion: 1 });
    const scheduled = await readProjection(db, home("5B"), HARBOR.incidentId);
    expect(scheduled.home?.windows).toEqual(["10:00–10:45", "14:00–14:45"]);
    const neighbour = await readProjection(db, home("6B"), HARBOR.incidentId);
    expect(neighbour.home).toMatchObject({ unitCode: "6B", limitMinutes: null });
    expect(JSON.stringify(neighbour)).not.toMatch(/5B|"minutes":60/);
    expect(neighbour.building).toBeUndefined();
  });
});
