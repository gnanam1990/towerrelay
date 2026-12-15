/** A grant covers the first 15 minutes of entry at its start, for one unit, service and crew. */
export const ENTRY_MINUTES = 15;
export const MAX_LIMIT_MINUTES = 1440;

export type GrantStatus = "requested" | "granted" | "withdrawn";

export interface Grant {
  readonly ref: string;
  readonly unitCode: string;
  readonly service: string;
  readonly crew: string;
  readonly start: number;
  readonly end: number;
  readonly status: GrantStatus;
  readonly expiresAt: string | null;
}

export interface EntryNeed {
  readonly unitCode: string;
  readonly service: string;
  readonly crew: string;
  readonly start: number;
}

export class LimitError extends Error {
  constructor() {
    super("Enter whole minutes from 1 to 1440.");
    this.name = "LimitError";
  }
}

/** Accepts an integer from 1 to 1440, or null to clear. Anything else throws. */
export function parseLimitMinutes(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_LIMIT_MINUTES) throw new LimitError();
  return value;
}

/** The canonical description of what a grant permits. Hashed for storage. */
export function grantFingerprint(fields: Omit<Grant, "ref" | "status" | "expiresAt">): string {
  return [fields.unitCode, fields.service, fields.crew, fields.start, fields.end].join("|");
}

/** True only for an active grant whose every bound field matches the entry. Silence never grants. */
export function grantCovers(grant: Grant, need: EntryNeed, now: Date): boolean {
  if (grant.status !== "granted") return false;
  if (grant.expiresAt && new Date(grant.expiresAt).getTime() <= now.getTime()) return false;
  return grant.unitCode === need.unitCode && grant.service === need.service && grant.crew === need.crew && grant.start === need.start && grant.end === need.start + ENTRY_MINUTES;
}
