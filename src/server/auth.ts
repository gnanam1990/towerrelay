import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Sql } from "./db";
import { AppError, badRequest, forbidden, notFound } from "./errors";

export type Role = "manager" | "resident" | "crew";

export type Action =
  | "read"
  | "events"
  | "view"
  | "report"
  | "limit"
  | "access"
  | "recovery"
  | "incident"
  | "link"
  | "approve"
  | "contact"
  | "close"
  | "option"
  | "work";

export interface Membership {
  readonly id: string;
  readonly buildingId: string;
  readonly role: Role;
  readonly unitCode: string | null;
  readonly crew: string | null;
}

export interface SessionContext {
  readonly membership: Membership;
  readonly sessionHash: string;
}

/** The building and crew assignment of whatever resource an action targets. */
export interface ResourceScope {
  readonly buildingId: string;
  readonly crew: string;
}

const INVITE_TTL_SECONDS = 15 * 60;
const SESSION_TTL_SECONDS = 12 * 60 * 60;

const ROLE_ACTIONS: Readonly<Record<Role, ReadonlySet<Action>>> = {
  manager: new Set(["read", "events", "view", "incident", "link", "approve", "contact", "close"]),
  resident: new Set(["read", "events", "view", "report", "limit", "access", "recovery"]),
  crew: new Set(["read", "events", "view", "option", "work"]),
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

interface MembershipRow {
  id: string;
  building_id: string;
  role: Role;
  unit_code: string | null;
  crew: string | null;
}

function toMembership(row: MembershipRow): Membership {
  return { id: row.id, buildingId: row.building_id, role: row.role, unitCode: row.unit_code, crew: row.crew };
}

export interface MembershipInput {
  readonly buildingId: string;
  readonly role: Role;
  readonly unitCode?: string;
  readonly crew?: string;
}

export async function createMembership(db: Sql, input: MembershipInput): Promise<Membership> {
  if ((input.role === "resident") !== Boolean(input.unitCode)) throw badRequest("Residents need exactly one unit.");
  if ((input.role === "crew") !== Boolean(input.crew)) throw badRequest("Crew members need a crew assignment.");
  if (input.unitCode) {
    const unit = await db.query("SELECT 1 FROM unit WHERE building_id = $1 AND code = $2", [input.buildingId, input.unitCode]);
    if (unit.rows.length === 0) throw badRequest("Unknown unit for this building.");
  }
  const result = await db.query<MembershipRow>(
    "INSERT INTO membership (id, building_id, role, unit_code, crew) VALUES ($1, $2, $3, $4, $5) RETURNING id, building_id, role, unit_code, crew",
    [randomUUID(), input.buildingId, input.role, input.unitCode ?? null, input.crew ?? null],
  );
  const row = result.rows[0];
  if (!row) throw new AppError("unavailable", "Could not create membership.");
  return toMembership(row);
}

export async function issueInvite(db: Sql, membershipId: string, options: { ttlSeconds?: number } = {}): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const ttl = options.ttlSeconds ?? INVITE_TTL_SECONDS;
  const expiresAt = new Date(Date.now() + ttl * 1000);
  await db.query("INSERT INTO invite (token_hash, membership_id, expires_at) VALUES ($1, $2, $3)", [hashToken(token), membershipId, expiresAt]);
  return { token, expiresAt };
}

/** Redeems a one-use invite into a revocable session. Any failure reads the same to the caller. */
export async function redeemInvite(db: Sql, token: string): Promise<{ sessionToken: string; membership: Membership; expiresAt: Date }> {
  const invalid = new AppError("invite_invalid", "This link has expired or was already used. Ask for a new link.");
  const claimed = await db.query<{ membership_id: string }>(
    "UPDATE invite SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING membership_id",
    [hashToken(token)],
  );
  const membershipId = claimed.rows[0]?.membership_id;
  if (!membershipId) throw invalid;
  const member = await db.query<MembershipRow>(
    "SELECT id, building_id, role, unit_code, crew FROM membership WHERE id = $1 AND revoked_at IS NULL",
    [membershipId],
  );
  const row = member.rows[0];
  if (!row) throw invalid;
  const sessionToken = newToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await db.query("INSERT INTO session (token_hash, membership_id, expires_at) VALUES ($1, $2, $3)", [hashToken(sessionToken), row.id, expiresAt]);
  return { sessionToken, membership: toMembership(row), expiresAt };
}

/** Returns the active session, or null when it is unknown, expired or revoked at any level. */
export async function resolveSession(db: Sql, token: string): Promise<SessionContext | null> {
  if (!token) return null;
  const sessionHash = hashToken(token);
  const result = await db.query<MembershipRow>(
    `SELECT m.id, m.building_id, m.role, m.unit_code, m.crew
       FROM session s JOIN membership m ON m.id = s.membership_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND m.revoked_at IS NULL`,
    [sessionHash],
  );
  const row = result.rows[0];
  return row ? { membership: toMembership(row), sessionHash } : null;
}

/** Re-checks a known session by hash, used by long-lived streams as a heartbeat. */
export async function isSessionActive(db: Sql, sessionHash: string): Promise<boolean> {
  const result = await db.query(
    `SELECT 1 FROM session s JOIN membership m ON m.id = s.membership_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND m.revoked_at IS NULL`,
    [sessionHash],
  );
  return result.rows.length > 0;
}

export async function revokeSession(db: Sql, token: string): Promise<void> {
  await db.query("UPDATE session SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL", [hashToken(token)]);
}

export async function revokeMembership(db: Sql, membershipId: string): Promise<void> {
  await db.query("UPDATE membership SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL", [membershipId]);
}

/**
 * Policy check for one action on one resource. A resource in another building, or a
 * job assigned to another crew, reads as not found so its existence never leaks.
 */
export function authorize(ctx: SessionContext, scope: ResourceScope, action: Action): void {
  const { membership } = ctx;
  if (membership.buildingId !== scope.buildingId) throw notFound();
  if (membership.role === "crew" && membership.crew !== scope.crew) throw notFound();
  if (!ROLE_ACTIONS[membership.role].has(action)) throw forbidden();
}
