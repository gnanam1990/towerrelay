import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  authorize,
  createMembership,
  hashToken,
  isSessionActive,
  issueInvite,
  redeemInvite,
  resolveSession,
  revokeMembership,
  revokeSession,
  type SessionContext,
} from "@/server/auth";
import { createBuilding } from "@/server/buildings";
import { createDb } from "@/server/db";
import { AppError } from "@/server/errors";
import { readUnitDirectory } from "@/server/projection";

let db: PGlite;

async function seedTwoBuildings(target: PGlite) {
  await createBuilding(target, {
    id: "hh",
    orgId: "org-harbor",
    orgName: "Harbor Homes (synthetic)",
    name: "Harbor House",
    zone: "Asia/Kolkata",
    units: ["5A", "5B", "7B"],
  });
  await createBuilding(target, {
    id: "qc",
    orgId: "org-quay",
    orgName: "Quay Living (synthetic)",
    name: "Quay Court",
    zone: "Asia/Kolkata",
    units: ["5B", "6B"],
  });
}

async function sessionFor(target: PGlite, input: Parameters<typeof createMembership>[1]): Promise<{ ctx: SessionContext; token: string }> {
  const membership = await createMembership(target, input);
  const invite = await issueInvite(target, membership.id);
  const redeemed = await redeemInvite(target, invite.token);
  const ctx = await resolveSession(target, redeemed.sessionToken);
  if (!ctx) throw new Error("session did not resolve");
  return { ctx, token: redeemed.sessionToken };
}

beforeEach(async () => {
  db = await createDb();
  await seedTwoBuildings(db);
});

afterEach(async () => {
  await db.close();
});

describe("invites", () => {
  it("redeems an invite exactly once", async () => {
    const membership = await createMembership(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    const invite = await issueInvite(db, membership.id);
    const first = await redeemInvite(db, invite.token);
    expect(first.membership.unitCode).toBe("5B");
    await expect(redeemInvite(db, invite.token)).rejects.toMatchObject({ code: "invite_invalid", status: 401 });
  });

  it("rejects an expired invite", async () => {
    const membership = await createMembership(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    const invite = await issueInvite(db, membership.id, { ttlSeconds: -1 });
    await expect(redeemInvite(db, invite.token)).rejects.toBeInstanceOf(AppError);
  });

  it("rejects an invite whose membership was revoked before use", async () => {
    const membership = await createMembership(db, { buildingId: "hh", role: "resident", unitCode: "7B" });
    const invite = await issueInvite(db, membership.id);
    await revokeMembership(db, membership.id);
    await expect(redeemInvite(db, invite.token)).rejects.toMatchObject({ code: "invite_invalid" });
  });

  it("stores only token hashes", async () => {
    const { token } = await sessionFor(db, { buildingId: "hh", role: "manager" });
    const sessions = await db.query<{ token_hash: string }>("SELECT token_hash FROM session");
    const invites = await db.query<{ token_hash: string }>("SELECT token_hash FROM invite");
    const stored = JSON.stringify([sessions.rows, invites.rows]);
    expect(stored).not.toContain(token);
    expect(sessions.rows.map((row) => row.token_hash)).toContain(hashToken(token));
  });

  it("rejects a membership for a unit that does not exist in the building", async () => {
    await expect(createMembership(db, { buildingId: "qc", role: "resident", unitCode: "7B" })).rejects.toBeInstanceOf(AppError);
  });
});

describe("sessions", () => {
  it("stops resolving once revoked", async () => {
    const { token } = await sessionFor(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    expect(await resolveSession(db, token)).not.toBeNull();
    await revokeSession(db, token);
    expect(await resolveSession(db, token)).toBeNull();
  });

  it("stops resolving when the membership is revoked", async () => {
    const { ctx, token } = await sessionFor(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    await revokeMembership(db, ctx.membership.id);
    expect(await resolveSession(db, token)).toBeNull();
  });

  it("fails the stream heartbeat as soon as the session is revoked", async () => {
    const { ctx, token } = await sessionFor(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    expect(await isSessionActive(db, ctx.sessionHash)).toBe(true);
    await revokeSession(db, token);
    expect(await isSessionActive(db, ctx.sessionHash)).toBe(false);
  });

  it("does not resolve an unknown token", async () => {
    expect(await resolveSession(db, "not-a-token")).toBeNull();
  });
});

describe("tenant isolation", () => {
  it("lets a resident read only their own unit in their own building", async () => {
    const { ctx } = await sessionFor(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    const own = await readUnitDirectory(db, ctx, "hh");
    expect(own.units.map((unit) => unit.code)).toEqual(["5B"]);
    expect(own.buildingName).toBe("Harbor House");
  });

  it("returns not found for the same unit code in another building", async () => {
    const { ctx } = await sessionFor(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    await expect(readUnitDirectory(db, ctx, "qc")).rejects.toMatchObject({ status: 404 });
  });

  it("gives a manager every unit of their building and none of another", async () => {
    const { ctx } = await sessionFor(db, { buildingId: "hh", role: "manager" });
    const directory = await readUnitDirectory(db, ctx, "hh");
    expect(directory.units).toHaveLength(3);
    const serialized = JSON.stringify(directory);
    expect(serialized).not.toContain("Quay");
    expect(serialized).not.toContain("6B");
    await expect(readUnitDirectory(db, ctx, "qc")).rejects.toMatchObject({ status: 404 });
  });
});

describe("authorization policy", () => {
  const harbor = { buildingId: "hh", crew: "demo-team" };

  it("allows each role only its own actions", async () => {
    const resident = await sessionFor(db, { buildingId: "hh", role: "resident", unitCode: "5B" });
    const manager = await sessionFor(db, { buildingId: "hh", role: "manager" });
    const crew = await sessionFor(db, { buildingId: "hh", role: "crew", crew: "demo-team" });
    expect(() => authorize(resident.ctx, harbor, "limit")).not.toThrow();
    expect(() => authorize(resident.ctx, harbor, "approve")).toThrow(expect.objectContaining({ status: 403 }));
    expect(() => authorize(manager.ctx, harbor, "approve")).not.toThrow();
    expect(() => authorize(manager.ctx, harbor, "limit")).toThrow(expect.objectContaining({ status: 403 }));
    expect(() => authorize(crew.ctx, harbor, "work")).not.toThrow();
    expect(() => authorize(crew.ctx, harbor, "approve")).toThrow(expect.objectContaining({ status: 403 }));
  });

  it("hides another building's resources as not found", async () => {
    const manager = await sessionFor(db, { buildingId: "hh", role: "manager" });
    expect(() => authorize(manager.ctx, { buildingId: "qc", crew: "demo-team" }, "read")).toThrow(expect.objectContaining({ status: 404 }));
  });

  it("denies a crew member who is not assigned to the job", async () => {
    const other = await sessionFor(db, { buildingId: "hh", role: "crew", crew: "night-team" });
    expect(() => authorize(other.ctx, harbor, "work")).toThrow(expect.objectContaining({ status: 404 }));
  });
});
