import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { grantCovers, ENTRY_MINUTES, parseLimitMinutes, type Grant } from "@/domain/grants";
import type { SessionContext } from "@/server/auth";
import { readAccessOverview, readOwnConsent, setAccess, setLimit } from "@/server/consent";
import { createDb } from "@/server/db";
import { registerOption } from "@/server/incidents";
import { fixtureOption, fixtureOptionInput, HARBOR, seedHarbor, type SeedResult } from "@/server/seed";

describe("limit parsing", () => {
  it("accepts whole minutes from 1 to 1440 and null to clear", () => {
    expect(parseLimitMinutes(60)).toBe(60);
    expect(parseLimitMinutes(1)).toBe(1);
    expect(parseLimitMinutes(1440)).toBe(1440);
    expect(parseLimitMinutes(null)).toBeNull();
  });

  it.each([0, -5, 1.5, 1441, "60", undefined, Number.NaN])("rejects %s", (value) => {
    expect(() => parseLimitMinutes(value)).toThrow();
  });
});

describe("grant coverage", () => {
  const grant: Grant = { ref: "g600", unitCode: "7B", service: "water", crew: "demo-team", start: 600, end: 600 + ENTRY_MINUTES, status: "granted", expiresAt: null };
  const need = { unitCode: "7B", service: "water", crew: "demo-team", start: 600 };
  const now = new Date("2026-12-18T00:00:00Z");

  it("covers the exact unit, service, crew and start", () => {
    expect(grantCovers(grant, need, now)).toBe(true);
  });

  it("requires fresh consent when any bound field changes", () => {
    expect(grantCovers(grant, { ...need, start: 840 }, now)).toBe(false);
    expect(grantCovers(grant, { ...need, crew: "night-team" }, now)).toBe(false);
    expect(grantCovers(grant, { ...need, unitCode: "8B" }, now)).toBe(false);
    expect(grantCovers(grant, { ...need, service: "power" }, now)).toBe(false);
  });

  it("does not cover when withdrawn, requested or expired", () => {
    expect(grantCovers({ ...grant, status: "withdrawn" }, need, now)).toBe(false);
    expect(grantCovers({ ...grant, status: "requested" }, need, now)).toBe(false);
    expect(grantCovers({ ...grant, expiresAt: "2026-12-17T00:00:00Z" }, need, now)).toBe(false);
  });
});

describe("consent records", () => {
  let db: PGlite;
  let seed: SeedResult;

  const as = (unitCode: string): SessionContext => {
    const membership = seed.residents.get(unitCode);
    if (!membership) throw new Error(`no resident ${unitCode}`);
    return { membership, sessionHash: `test-${unitCode}` };
  };
  const manager = (): SessionContext => ({ membership: seed.manager, sessionHash: "test-manager" });
  const crew = (): SessionContext => ({ membership: seed.crew, sessionHash: "test-crew" });

  beforeEach(async () => {
    db = await createDb();
    seed = await seedHarbor(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it("seeds 7B's three entry grants as granted", async () => {
    const own = await readOwnConsent(db, as("7B"), HARBOR.incidentId);
    expect(own.grants.map((grant) => `${grant.ref}:${grant.status}`).sort()).toEqual(["g540:granted", "g600:granted", "g840:granted"]);
  });

  it("stores, changes and clears a private limit while keeping history", async () => {
    expect((await setLimit(db, as("5B"), HARBOR.incidentId, 60)).minutes).toBe(60);
    expect((await setLimit(db, as("5B"), HARBOR.incidentId, 40)).minutes).toBe(40);
    expect((await setLimit(db, as("5B"), HARBOR.incidentId, null)).minutes).toBeNull();
    const own = await readOwnConsent(db, as("5B"), HARBOR.incidentId);
    expect(own.limitMinutes).toBeNull();
    const history = await db.query<{ minutes: number | null }>("SELECT minutes FROM limit_history WHERE unit_code = '5B' ORDER BY id");
    expect(history.rows.map((row) => row.minutes)).toEqual([60, 40, null]);
  });

  it("rejects invalid minutes at the boundary", async () => {
    await expect(setLimit(db, as("5B"), HARBOR.incidentId, 0)).rejects.toMatchObject({ status: 400 });
    await expect(setLimit(db, as("5B"), HARBOR.incidentId, 59.5)).rejects.toMatchObject({ status: 400 });
  });

  it("allows only residents to set a limit", async () => {
    await expect(setLimit(db, manager(), HARBOR.incidentId, 60)).rejects.toMatchObject({ status: 403 });
    await expect(setLimit(db, crew(), HARBOR.incidentId, 60)).rejects.toMatchObject({ status: 403 });
  });

  it("reveals 5B's limit to no neighbour and no manager", async () => {
    await setLimit(db, as("5B"), HARBOR.incidentId, 60);
    const neighbour = await readOwnConsent(db, as("6B"), HARBOR.incidentId);
    expect(JSON.stringify(neighbour)).not.toMatch(/5B|60/);
    const overview = await readAccessOverview(db, manager(), HARBOR.incidentId);
    expect(JSON.stringify(overview)).not.toMatch(/5B|limit|minutes/i);
  });

  it("lets 7B withdraw 14:00 while keeping 10:00", async () => {
    const receipt = await setAccess(db, as("7B"), HARBOR.incidentId, "g840", "withdrawn");
    expect(receipt).toMatchObject({ ref: "g840", status: "withdrawn", start: 840, window: "14:00–14:15" });
    const own = await readOwnConsent(db, as("7B"), HARBOR.incidentId);
    const status = Object.fromEntries(own.grants.map((grant) => [grant.ref, grant.status]));
    expect(status).toEqual({ g540: "granted", g600: "granted", g840: "withdrawn" });
  });

  it("refuses a resident acting on another home's grant", async () => {
    await expect(setAccess(db, as("5B"), HARBOR.incidentId, "g840", "withdrawn")).rejects.toMatchObject({ status: 404 });
  });

  it("refuses an expired grant", async () => {
    await db.query("UPDATE access_grant SET expires_at = now() - interval '1 minute' WHERE ref = 'g840'");
    await expect(setAccess(db, as("7B"), HARBOR.incidentId, "g840", "granted")).rejects.toMatchObject({ status: 409 });
  });

  it("asks fresh consent for a newly offered window", async () => {
    await registerOption(db, crew(), HARBOR.incidentId, fixtureOptionInput(fixtureOption("LATE")));
    const own = await readOwnConsent(db, as("7B"), HARBOR.incidentId);
    expect(own.grants.find((grant) => grant.ref === "g960")?.status).toBe("requested");
    await setAccess(db, as("7B"), HARBOR.incidentId, "g960", "granted");
    const after = await readOwnConsent(db, as("7B"), HARBOR.incidentId);
    expect(after.grants.find((grant) => grant.ref === "g960")?.status).toBe("granted");
    expect(after.grants.find((grant) => grant.ref === "g600")?.status).toBe("granted");
  });

  it("refuses an option that reuses a grant reference for a different time", async () => {
    const forged = { ...fixtureOptionInput(fixtureOption("LATE")), id: "LATE2", entries: [{ grantRef: "g840", unitCode: "7B", start: 960 }] };
    await expect(registerOption(db, crew(), HARBOR.incidentId, forged)).rejects.toMatchObject({ status: 409 });
  });

  it("shows the manager access status per home without any limit", async () => {
    await setAccess(db, as("7B"), HARBOR.incidentId, "g840", "withdrawn");
    const overview = await readAccessOverview(db, manager(), HARBOR.incidentId);
    expect(overview.find((grant) => grant.ref === "g840")).toMatchObject({ unitCode: "7B", status: "withdrawn", window: "14:00–14:15" });
  });
});

describe("consent atomicity", () => {
  it("stores no grant request when the option itself is refused", async () => {
    const db = await createDb();
    const seed = await seedHarbor(db);
    const crew: SessionContext = { membership: seed.crew, sessionHash: "test-crew" };
    const forged = { ...fixtureOptionInput(fixtureOption("LATE")), id: "LATE3", entries: [{ grantRef: "g960", unitCode: "7B", start: 960 }, { grantRef: "g840", unitCode: "7B", start: 600 }] };
    await expect(registerOption(db, crew, HARBOR.incidentId, forged)).rejects.toMatchObject({ status: 409 });
    const left = await db.query("SELECT 1 FROM access_grant WHERE ref = 'g960'");
    expect(left.rows).toHaveLength(0);
    await db.close();
  });
});
