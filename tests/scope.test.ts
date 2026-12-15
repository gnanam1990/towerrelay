import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import harbor from "../docs/build-pack/08-reference/fixtures/harbor.json";
import { createMembership, issueInvite, redeemInvite, resolveSession, type MembershipInput, type SessionContext } from "@/server/auth";
import { createBuilding } from "@/server/buildings";
import { createDb, withTransaction } from "@/server/db";
import { resolveScope, validateTopology, type Topology } from "@/domain/scope";
import { formatMinutes, toUtcIso } from "@/domain/time";
import {
  assertMapCurrent,
  createIncident,
  createReport,
  detachReport,
  linkReport,
  loadIncident,
  publishServiceMap,
  registerOption,
} from "@/server/incidents";
import { HARBOR, seedHarbor } from "@/server/seed";

const topology: Topology = { mapVersion: harbor.mapVersion, units: harbor.units, groups: harbor.groups };

describe("topology validation", () => {
  it("accepts the Harbor House fixture", () => {
    expect(validateTopology(topology)).toEqual([]);
  });

  it("rejects duplicate units", () => {
    const problems = validateTopology({ ...topology, units: [...topology.units, "5B"] });
    expect(problems.join()).toMatch(/duplicate/i);
  });

  it("rejects a group member that is not a unit", () => {
    const problems = validateTopology({ ...topology, groups: { ...topology.groups, B: [...(topology.groups.B ?? []), "13B"] } });
    expect(problems.join()).toMatch(/unknown unit 13B/);
  });

  it("rejects a unit with no service edge", () => {
    const problems = validateTopology({ mapVersion: 1, units: ["1A", "1B"], groups: { B: ["1B"] } });
    expect(problems.join()).toMatch(/1A has no service edge/);
  });

  it("rejects an empty group", () => {
    expect(validateTopology({ ...topology, groups: { ...topology.groups, C: [] } }).join()).toMatch(/empty/);
  });
});

describe("scope resolution", () => {
  it("resolves ALL to 48 distinct units", () => {
    const all = resolveScope(topology, 1, "ALL");
    expect(all).toHaveLength(48);
    expect(new Set(all).size).toBe(48);
  });

  it("resolves line B to exactly the 12 B units", () => {
    const b = resolveScope(topology, 1, "B");
    expect(b).toHaveLength(12);
    expect(b.every((code) => code.endsWith("B"))).toBe(true);
  });

  it("rejects an unknown group and a stale map version", () => {
    expect(() => resolveScope(topology, 1, "C")).toThrow(/unknown group/i);
    expect(() => resolveScope(topology, 2, "B")).toThrow(/map version/i);
  });

  it("does not resolve inherited object keys as groups", () => {
    expect(() => resolveScope(topology, 1, "constructor")).toThrow(/unknown group/i);
    expect(() => resolveScope(topology, 1, "__proto__")).toThrow(/unknown group/i);
  });
});

describe("time display", () => {
  it("formats minutes from local midnight and converts to UTC", () => {
    expect(formatMinutes(600)).toBe("10:00");
    expect(formatMinutes(885)).toBe("14:45");
    expect(toUtcIso("2026-12-18", 600, "Asia/Kolkata")).toBe("2026-12-18T04:30:00.000Z");
  });

  it("rejects a local time that is repeated or skipped by a clock change", () => {
    expect(() => toUtcIso("2026-11-01", 90, "America/New_York")).toThrow(/ambiguous or missing/);
    expect(() => toUtcIso("2026-03-08", 150, "America/New_York")).toThrow(/ambiguous or missing/);
    expect(toUtcIso("2026-11-01", 180, "America/New_York")).toBe("2026-11-01T08:00:00.000Z");
  });

  it("rejects minutes outside the day", () => {
    expect(() => formatMinutes(-1)).toThrow();
    expect(() => formatMinutes(1441)).toThrow();
  });
});

describe("incident intake", () => {
  let db: PGlite;

  async function sessionFor(input: MembershipInput): Promise<SessionContext> {
    const membership = await createMembership(db, input);
    const invite = await issueInvite(db, membership.id);
    const { sessionToken } = await redeemInvite(db, invite.token);
    const ctx = await resolveSession(db, sessionToken);
    if (!ctx) throw new Error("no session");
    return ctx;
  }

  beforeEach(async () => {
    db = await createDb();
    await seedHarbor(db);
    await createBuilding(db, { id: "qc", orgId: "org-quay", orgName: "Quay Living (synthetic)", name: "Quay Court", zone: "Asia/Kolkata", units: ["5B", "9B"] });
  });

  afterEach(async () => {
    await db.close();
  });

  it("seeds 48 units, a verified map with 12 homes on B, and three authorized options", async () => {
    const units = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM unit WHERE building_id = $1", [HARBOR.buildingId]);
    expect(units.rows[0]?.n).toBe(48);
    const b = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM service_edge WHERE building_id = $1 AND grp = 'B'", [HARBOR.buildingId]);
    expect(b.rows[0]?.n).toBe(12);
    const incident = await loadIncident(db, HARBOR.incidentId);
    expect(incident.phase).toBe("Review");
    expect(incident.options.map((option) => option.id).sort()).toEqual(["ALL", "ONE", "SPLIT"]);
    expect(incident.options.find((option) => option.id === "ALL")?.affected).toHaveLength(48);
    expect(incident.options.find((option) => option.id === "SPLIT")?.affected).toHaveLength(12);
  });

  it("files a private report and suggests the active case for the same service", async () => {
    const resident = await sessionFor({ buildingId: HARBOR.buildingId, role: "resident", unitCode: "3B" });
    const result = await createReport(db, resident, { service: "water", category: "low_pressure" });
    expect(result.report.status).toBe("received");
    expect(result.suggestions.map((s) => s.incidentId)).toContain(HARBOR.incidentId);
    expect(JSON.stringify(result.suggestions)).not.toMatch(/9B|reported_at|author/);
  });

  it("suggests nothing for another service", async () => {
    const resident = await sessionFor({ buildingId: HARBOR.buildingId, role: "resident", unitCode: "3B" });
    const result = await createReport(db, resident, { service: "lift", category: "other" });
    expect(result.suggestions).toEqual([]);
  });

  it("rejects an unknown report category", async () => {
    const resident = await sessionFor({ buildingId: HARBOR.buildingId, role: "resident", unitCode: "3B" });
    await expect(createReport(db, resident, { service: "water", category: "flood" as never })).rejects.toMatchObject({ status: 400 });
  });

  it("lets only a manager link a report, and keeps it when detached", async () => {
    const resident = await sessionFor({ buildingId: HARBOR.buildingId, role: "resident", unitCode: "3B" });
    const manager = await sessionFor({ buildingId: HARBOR.buildingId, role: "manager" });
    const { report } = await createReport(db, resident, { service: "water", category: "no_water" });
    await expect(linkReport(db, resident, HARBOR.incidentId, report.id)).rejects.toMatchObject({ status: 403 });
    await linkReport(db, manager, HARBOR.incidentId, report.id);
    await detachReport(db, manager, HARBOR.incidentId, report.id);
    const row = await db.query<{ incident_id: string | null; detached_at: Date | null }>("SELECT incident_id, detached_at FROM report WHERE id = $1", [report.id]);
    expect(row.rows[0]?.incident_id).toBe(HARBOR.incidentId);
    expect(row.rows[0]?.detached_at).not.toBeNull();
    await linkReport(db, manager, HARBOR.incidentId, report.id);
    const events = await db.query<{ action: string }>("SELECT action FROM report_link_event WHERE report_id = $1 ORDER BY id", [report.id]);
    expect(events.rows.map((event) => event.action)).toEqual(["linked", "detached", "linked"]);
  });

  it("creates no case when one of its reports cannot be linked", async () => {
    const resident = await sessionFor({ buildingId: HARBOR.buildingId, role: "resident", unitCode: "3B" });
    const manager = await sessionFor({ buildingId: HARBOR.buildingId, role: "manager" });
    const { report } = await createReport(db, resident, { service: "water", category: "no_water" });
    const input = { id: "inc-partial", service: "water", mapVersion: 1, crew: HARBOR.crew, title: "Partial", localDate: "2026-12-19", reportIds: [report.id, "missing"] };
    await expect(createIncident(db, manager, input)).rejects.toMatchObject({ status: 404 });
    const left = await db.query("SELECT id FROM incident WHERE id = 'inc-partial'");
    expect(left.rows).toHaveLength(0);
  });

  it("rolls back every write when a step inside a transaction fails", async () => {
    await expect(
      withTransaction(db, async (tx) => {
        await tx.query("INSERT INTO service_map (building_id, service, map_version, verified_by) VALUES ('qc', 'power', 1, 'test')");
        throw new Error("edge insert failed");
      }),
    ).rejects.toThrow("edge insert failed");
    const header = await db.query("SELECT 1 FROM service_map WHERE building_id = 'qc' AND service = 'power'");
    expect(header.rows).toHaveLength(0);
  });

  it("refuses to link a report from another property", async () => {
    const outsider = await sessionFor({ buildingId: "qc", role: "resident", unitCode: "9B" });
    const manager = await sessionFor({ buildingId: HARBOR.buildingId, role: "manager" });
    const { report } = await createReport(db, outsider, { service: "water", category: "no_water" });
    await expect(linkReport(db, manager, HARBOR.incidentId, report.id)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses a manager of another property", async () => {
    const otherManager = await sessionFor({ buildingId: "qc", role: "manager" });
    const resident = await sessionFor({ buildingId: HARBOR.buildingId, role: "resident", unitCode: "3B" });
    const { report } = await createReport(db, resident, { service: "water", category: "no_water" });
    await expect(linkReport(db, otherManager, HARBOR.incidentId, report.id)).rejects.toMatchObject({ status: 404 });
  });

  it("registers an authorized option only from the assigned crew", async () => {
    const crew = await sessionFor({ buildingId: HARBOR.buildingId, role: "crew", crew: HARBOR.crew });
    const otherCrew = await sessionFor({ buildingId: HARBOR.buildingId, role: "crew", crew: "night-team" });
    const manager = await sessionFor({ buildingId: HARBOR.buildingId, role: "manager" });
    const late = {
      id: "LATE",
      group: "B",
      mapVersion: 1,
      windows: [[600, 645], [960, 1005]] as [number, number][],
      verifiedReturnBetween: true,
      entries: [
        { grantRef: "g600", unitCode: "7B", start: 600 },
        { grantRef: "g960", unitCode: "7B", start: 960 },
      ],
    };
    await expect(registerOption(db, otherCrew, HARBOR.incidentId, late)).rejects.toMatchObject({ status: 404 });
    await expect(registerOption(db, manager, HARBOR.incidentId, late)).rejects.toMatchObject({ status: 403 });
    const option = await registerOption(db, crew, HARBOR.incidentId, late);
    expect(option.affected).toHaveLength(12);
    expect(option.technician).toBe(crew.membership.id);
    await expect(registerOption(db, crew, HARBOR.incidentId, late)).rejects.toMatchObject({ status: 409 });
  });

  it("rejects malformed windows, unknown groups and stale maps", async () => {
    const crew = await sessionFor({ buildingId: HARBOR.buildingId, role: "crew", crew: HARBOR.crew });
    const base = { id: "X", group: "B", mapVersion: 1, verifiedReturnBetween: false, entries: [], windows: [[600, 645]] as [number, number][] };
    await expect(registerOption(db, crew, HARBOR.incidentId, { ...base, windows: [[600, 600]] })).rejects.toMatchObject({ status: 400 });
    await expect(registerOption(db, crew, HARBOR.incidentId, { ...base, windows: [[600.5, 645]] })).rejects.toMatchObject({ status: 400 });
    await expect(registerOption(db, crew, HARBOR.incidentId, { ...base, windows: [[700, 760], [600, 650]] })).rejects.toMatchObject({ status: 400 });
    await expect(registerOption(db, crew, HARBOR.incidentId, { ...base, windows: [[1400, 1500]] })).rejects.toMatchObject({ status: 400 });
    await expect(registerOption(db, crew, HARBOR.incidentId, { ...base, group: "Z" })).rejects.toMatchObject({ status: 400 });
    await expect(registerOption(db, crew, HARBOR.incidentId, { ...base, mapVersion: 2 })).rejects.toMatchObject({ status: 409 });
  });

  it("blocks approval checks once a newer map is published", async () => {
    const incident = await loadIncident(db, HARBOR.incidentId);
    await expect(assertMapCurrent(db, incident)).resolves.toBeUndefined();
    await publishServiceMap(db, { buildingId: HARBOR.buildingId, service: "water", mapVersion: 2, units: harbor.units, groups: harbor.groups, verifiedBy: "facilities (synthetic)" });
    await expect(assertMapCurrent(db, incident)).rejects.toMatchObject({ status: 409, code: "stale_revision" });
  });
});
