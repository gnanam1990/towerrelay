import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextWork, tally } from "@/domain/recovery";
import type { SessionContext } from "@/server/auth";
import { executeCommand, type Receipt } from "@/server/commands";
import { createDb } from "@/server/db";
import { readProjection } from "@/server/projection";
import { fixtureOption, fixtureOptionInput, HARBOR, seedHarbor, type SeedResult } from "@/server/seed";

describe("work order (pure)", () => {
  it("starts windows only in order and only after the previous return is recorded", () => {
    expect(nextWork(["pending", "pending"], "start", 1)).toEqual({ error: "Start the earlier visit first." });
    const first = nextWork(["pending", "pending"], "start", 0);
    expect(first).toEqual({ states: ["started", "pending"], phase: "Working" });
    expect(nextWork(["started", "pending"], "start", 1)).toEqual({ error: "Record that service returned before the next visit." });
    expect(nextWork(["restored", "pending"], "start", 1)).toEqual({ states: ["restored", "started"], phase: "Working" });
  });

  it("pauses on a failed intermediate return and resumes once service is back", () => {
    expect(nextWork(["started", "pending"], "pause", 0)).toEqual({ states: ["failed", "pending"], phase: "Paused" });
    expect(nextWork(["failed", "pending"], "start", 1)).toMatchObject({ error: expect.any(String) });
    expect(nextWork(["failed", "pending"], "restored", 0)).toEqual({ states: ["restored", "pending"], phase: "Working" });
  });

  it("blocks completion until every visit has a recorded return", () => {
    expect(nextWork(["restored", "started"], "complete", 1)).toMatchObject({ error: expect.any(String) });
    expect(nextWork(["restored", "pending"], "complete", 1)).toMatchObject({ error: expect.any(String) });
    expect(nextWork(["restored", "restored"], "complete", 1)).toEqual({ states: ["restored", "restored"], phase: "Verifying" });
  });

  it("refuses unknown windows", () => {
    expect(nextWork(["pending"], "start", 3)).toMatchObject({ error: expect.any(String) });
  });
});

describe("recovery tally (pure)", () => {
  const affected = ["1B", "2B", "3B"];
  it("keeps no reply separate from still out and closes only at all confirmed", () => {
    const partial = tally(affected, new Map([["1B", "restored"], ["2B", "still_out"]]));
    expect(partial).toEqual({ total: 3, confirmed: ["1B"], stillOut: ["2B"], unknown: ["3B"], canClose: false });
    expect(tally(affected, new Map(affected.map((unit) => [unit, "restored" as const]))).canClose).toBe(true);
    expect(tally([], new Map()).canClose).toBe(false);
  });
});

describe("restoration", () => {
  let db: PGlite;
  let seed: SeedResult;
  let counter = 0;
  const home = (unit: string): SessionContext => {
    const membership = seed.residents.get(unit);
    if (!membership) throw new Error(unit);
    return { membership, sessionHash: `test-${unit}` };
  };
  const manager = (): SessionContext => ({ membership: seed.manager, sessionHash: "test-manager" });
  const crew = (): SessionContext => ({ membership: seed.crew, sessionHash: "test-crew" });
  const revision = async () => (await db.query<{ revision: number }>("SELECT revision FROM incident WHERE id = $1", [HARBOR.incidentId])).rows[0]?.revision ?? -1;
  const run = async (ctx: SessionContext, body: Record<string, unknown>): Promise<Receipt> =>
    executeCommand(db, ctx, HARBOR.incidentId, { ...body, expectedRevision: await revision() }, `r-${++counter}`);
  const affected = Array.from({ length: 12 }, (_, index) => `${index + 1}B`);

  /** The PRD story: 5B limits to 60, 7B withdraws 14:00, crew offers LATE, 7B agrees, manager approves LATE. */
  async function approveLate(): Promise<void> {
    await run(home("5B"), { kind: "limit", minutes: 60 });
    await run(manager(), { kind: "approve", optionId: "SPLIT", mapVersion: 1 });
    await run(home("7B"), { kind: "access", grantRef: "g840", status: "withdrawn" });
    await run(crew(), { kind: "option", option: fixtureOptionInput(fixtureOption("LATE")) });
    await run(home("7B"), { kind: "access", grantRef: "g960", status: "granted" });
    await run(manager(), { kind: "approve", optionId: "LATE", mapVersion: 1 });
  }

  async function finishWork(): Promise<void> {
    await run(crew(), { kind: "work", ordinal: 0, action: "start" });
    await run(crew(), { kind: "work", ordinal: 0, action: "restored" });
    await run(crew(), { kind: "work", ordinal: 1, action: "start" });
    await run(crew(), { kind: "work", ordinal: 1, action: "restored" });
    await run(crew(), { kind: "work", ordinal: 1, action: "complete" });
  }

  beforeEach(async () => {
    db = await createDb();
    seed = await seedHarbor(db);
    counter = 0;
  });

  afterEach(async () => {
    await db.close();
  });

  it("refuses work before approval and from anyone but the crew", async () => {
    await expect(run(crew(), { kind: "work", ordinal: 0, action: "start" })).rejects.toMatchObject({ status: 409, code: "invalid_transition" });
    await approveLate();
    await expect(run(manager(), { kind: "work", ordinal: 0, action: "start" })).rejects.toMatchObject({ status: 403 });
    await expect(run(home("9B"), { kind: "work", ordinal: 0, action: "start" })).rejects.toMatchObject({ status: 403 });
  });

  it("requires the intermediate return and blocks early completion", async () => {
    await approveLate();
    expect((await run(crew(), { kind: "work", ordinal: 0, action: "start" })).phase).toBe("Working");
    await expect(run(crew(), { kind: "work", ordinal: 1, action: "start" })).rejects.toMatchObject({ code: "invalid_transition" });
    await expect(run(crew(), { kind: "work", ordinal: 1, action: "complete" })).rejects.toMatchObject({ code: "invalid_transition" });
    expect((await run(crew(), { kind: "work", ordinal: 0, action: "pause" })).phase).toBe("Paused");
    await expect(run(crew(), { kind: "work", ordinal: 1, action: "start" })).rejects.toMatchObject({ code: "invalid_transition" });
    expect((await run(crew(), { kind: "work", ordinal: 0, action: "restored" })).phase).toBe("Working");
  });

  it("refuses recovery answers before the work is complete and from homes outside the plan", async () => {
    await approveLate();
    await expect(run(home("9B"), { kind: "recovery", status: "restored" })).rejects.toMatchObject({ code: "invalid_transition" });
    await finishWork();
    await expect(run(home("9A"), { kind: "recovery", status: "restored" })).rejects.toMatchObject({ status: 403 });
  });

  it("gives 9B and 12B distinct actions and closes only at 12 of 12", async () => {
    await approveLate();
    await finishWork();
    for (const unit of affected.filter((code) => code !== "9B" && code !== "12B")) await run(home(unit), { kind: "recovery", status: "restored" });
    await run(home("9B"), { kind: "recovery", status: "still_out" });

    const view = await readProjection(db, manager(), HARBOR.incidentId);
    expect(view.recovery).toMatchObject({ total: 12, confirmed: 10, stillOut: ["9B"], unknown: ["12B"] });
    expect(view.recovery?.followUps.map((followUp) => followUp.unit)).toEqual(["9B"]);
    await expect(run(manager(), { kind: "close" })).rejects.toMatchObject({ status: 409, code: "invalid_transition" });

    await run(home("12B"), { kind: "recovery", status: "restored" });
    await expect(run(manager(), { kind: "close" })).rejects.toMatchObject({ code: "invalid_transition" });

    await run(home("9B"), { kind: "recovery", status: "restored" });
    const resolved = await readProjection(db, manager(), HARBOR.incidentId);
    expect(resolved.recovery).toMatchObject({ confirmed: 12, stillOut: [], unknown: [], followUps: [] });
    expect((await run(manager(), { kind: "close" })).phase).toBe("Closed");
  });

  it("reopens a closed case on a corrected answer and keeps the earlier audit", async () => {
    await approveLate();
    await finishWork();
    for (const unit of affected) await run(home(unit), { kind: "recovery", status: "restored" });
    await run(manager(), { kind: "close" });
    const receipt = await run(home("9B"), { kind: "recovery", status: "still_out" });
    expect(receipt.phase).toBe("Verifying");
    const history = await db.query<{ status: string }>("SELECT status FROM recovery_history WHERE incident_id = $1 AND unit_code = '9B' ORDER BY id", [HARBOR.incidentId]);
    expect(history.rows.map((row) => row.status)).toEqual(["restored", "still_out"]);
    const closes = await db.query("SELECT 1 FROM incident_event WHERE incident_id = $1 AND kind = 'close'", [HARBOR.incidentId]);
    expect(closes.rows).toHaveLength(1);
    const own = await readProjection(db, home("9B"), HARBOR.incidentId);
    expect(own.home?.recovery).toEqual({ status: "still_out", canAnswer: true });
    const technician = await readProjection(db, crew(), HARBOR.incidentId);
    expect(technician.recovery).toBeUndefined();
    expect(technician.building?.units.every((unit) => unit.recovery === null)).toBe(true);
    expect(JSON.stringify(own)).not.toMatch(/12B|10B|stillOut|followUps/);
  });

  it("pauses work when entry permission is withdrawn mid-job and blocks new starts", async () => {
    await approveLate();
    await run(crew(), { kind: "work", ordinal: 0, action: "start" });
    await run(crew(), { kind: "work", ordinal: 0, action: "restored" });
    const withdrawn = await run(home("7B"), { kind: "access", grantRef: "g960", status: "withdrawn" });
    expect(withdrawn.phase).toBe("Paused");
    await expect(run(crew(), { kind: "work", ordinal: 1, action: "start" })).rejects.toMatchObject({ code: "invalid_transition" });
    const view = await readProjection(db, crew(), HARBOR.incidentId);
    expect(view.work?.windows.map((window) => window.state)).toEqual(["restored", "pending"]);
  });

  it("lets the manager approve a revised plan from a paused job and keeps the earlier visits in history", async () => {
    await approveLate();
    await run(crew(), { kind: "work", ordinal: 0, action: "start" });
    await run(crew(), { kind: "work", ordinal: 0, action: "restored" });
    await run(home("7B"), { kind: "access", grantRef: "g960", status: "withdrawn" });
    // 7B can let the crew in at 14:00 instead, which makes the SPLIT plan feasible again.
    const regranted = await run(home("7B"), { kind: "access", grantRef: "g840", status: "granted" });
    expect(regranted.phase).toBe("Paused");
    const approved = await run(manager(), { kind: "approve", optionId: "SPLIT", mapVersion: 1 });
    expect(approved.phase).toBe("Approved");

    const view = await readProjection(db, crew(), HARBOR.incidentId);
    expect(view.work?.windows.map((window) => window.state)).toEqual(["pending", "pending"]);
    const history = await db.query<{ option_id: string; state: string }>(
      "SELECT a.option_id, w.state FROM work_log w JOIN approval a ON a.id = w.approval_id WHERE a.incident_id = $1 ORDER BY w.ordinal",
      [HARBOR.incidentId],
    );
    expect(history.rows).toEqual([{ option_id: "LATE", state: "restored" }]);
  });
});
