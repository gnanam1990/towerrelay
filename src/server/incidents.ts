import { randomUUID } from "node:crypto";
import { resolveScope, ScopeError, validateTopology, type Topology } from "@/domain/scope";
import { MINUTES_PER_DAY } from "@/domain/time";
import { authorize, type SessionContext } from "./auth";
import { withTransaction, type Sql } from "./db";
import { AppError, badRequest, notFound } from "./errors";
import { requestGrants } from "./grantStore";

export type Phase = "Draft" | "Review" | "Blocked" | "Approved" | "Working" | "Paused" | "Verifying" | "Closed";
export type ReportCategory = "no_water" | "low_pressure" | "discoloured" | "other";
export const REPORT_CATEGORIES: readonly ReportCategory[] = ["no_water", "low_pressure", "discoloured", "other"];

export type Window = readonly [number, number];

/** One entry the crew needs: a unit, a visit start and the grant reference that covers it. */
export interface EntryRequirement {
  readonly grantRef: string;
  readonly unitCode: string;
  readonly start: number;
}

export interface WorkOption {
  readonly id: string;
  readonly technician: string;
  readonly group: string;
  readonly mapVersion: number;
  readonly windows: readonly Window[];
  readonly verifiedReturnBetween: boolean;
  readonly entries: readonly EntryRequirement[];
  readonly affected: readonly string[];
  readonly createdAt: string;
}

export interface Incident {
  readonly id: string;
  readonly buildingId: string;
  readonly service: string;
  readonly title: string;
  readonly mapVersion: number;
  readonly crew: string;
  readonly localDate: string;
  readonly zone: string;
  readonly phase: Phase;
  readonly revision: number;
  readonly options: readonly WorkOption[];
}

export interface OptionInput {
  readonly id: string;
  readonly group: string;
  readonly mapVersion: number;
  readonly windows: readonly Window[];
  readonly verifiedReturnBetween: boolean;
  readonly entries: readonly EntryRequirement[];
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ACTIVE_PHASES: readonly Phase[] = ["Draft", "Review", "Blocked", "Approved", "Working", "Paused", "Verifying"];

export async function publishServiceMap(
  db: Sql,
  input: { buildingId: string; service: string; mapVersion: number; units: readonly string[]; groups: Readonly<Record<string, readonly string[]>>; verifiedBy: string },
): Promise<void> {
  const problems = validateTopology({ mapVersion: input.mapVersion, units: input.units, groups: input.groups });
  if (problems.length > 0) throw badRequest(`Invalid service map: ${problems.join("; ")}`);
  const known = await db.query<{ code: string }>("SELECT code FROM unit WHERE building_id = $1", [input.buildingId]);
  const codes = new Set(known.rows.map((row) => row.code));
  const missing = input.units.filter((unit) => !codes.has(unit));
  if (missing.length > 0 || codes.size !== input.units.length) throw badRequest("Service map units do not match the building.");
  await withTransaction(db, async (tx) => {
    await tx.query("INSERT INTO service_map (building_id, service, map_version, verified_by) VALUES ($1, $2, $3, $4)", [
      input.buildingId,
      input.service,
      input.mapVersion,
      input.verifiedBy,
    ]);
    for (const [group, members] of Object.entries(input.groups)) {
      for (const unit of members) {
        await tx.query("INSERT INTO service_edge (building_id, service, map_version, grp, unit_code) VALUES ($1, $2, $3, $4, $5)", [
          input.buildingId,
          input.service,
          input.mapVersion,
          group,
          unit,
        ]);
      }
    }
  });
}

export async function loadTopology(db: Sql, buildingId: string, service: string, mapVersion: number): Promise<Topology> {
  const edges = await db.query<{ grp: string; unit_code: string }>(
    "SELECT grp, unit_code FROM service_edge WHERE building_id = $1 AND service = $2 AND map_version = $3 ORDER BY grp, unit_code",
    [buildingId, service, mapVersion],
  );
  const units = await db.query<{ code: string }>("SELECT code FROM unit WHERE building_id = $1 ORDER BY floor, position", [buildingId]);
  const groups: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  for (const edge of edges.rows) (groups[edge.grp] ??= []).push(edge.unit_code);
  return { mapVersion, units: units.rows.map((row) => row.code), groups };
}

export async function currentMapVersion(db: Sql, buildingId: string, service: string): Promise<number> {
  const result = await db.query<{ v: number | null }>("SELECT max(map_version) AS v FROM service_map WHERE building_id = $1 AND service = $2", [buildingId, service]);
  const version = result.rows[0]?.v;
  if (!version) throw notFound();
  return version;
}

interface IncidentRow {
  id: string;
  building_id: string;
  service: string;
  title: string;
  map_version: number;
  crew: string;
  local_date: string;
  zone: string;
  phase: Phase;
  revision: number;
}

interface OptionRow {
  id: string;
  technician: string;
  grp: string;
  map_version: number;
  windows: [number, number][];
  verified_return: boolean;
  entries: EntryRequirement[];
  created_at: Date;
}

/** Loads an incident with its options. Callers must authorize before returning any of it. */
export async function loadIncident(db: Sql, incidentId: string, options: { forUpdate?: boolean } = {}): Promise<Incident> {
  const lock = options.forUpdate ? " FOR UPDATE OF i" : "";
  const result = await db.query<IncidentRow>(
    `SELECT i.id, i.building_id, i.service, i.title, i.map_version, i.crew, to_char(i.local_date, 'YYYY-MM-DD') AS local_date,
            b.zone, i.phase, i.revision
       FROM incident i JOIN building b ON b.id = i.building_id WHERE i.id = $1${lock}`,
    [incidentId],
  );
  const row = result.rows[0];
  if (!row) throw notFound();
  const topology = await loadTopology(db, row.building_id, row.service, row.map_version);
  const optionRows = await db.query<OptionRow>(
    "SELECT id, technician, grp, map_version, windows, verified_return, entries, created_at FROM work_option WHERE incident_id = $1 ORDER BY created_at, id",
    [incidentId],
  );
  return {
    id: row.id,
    buildingId: row.building_id,
    service: row.service,
    title: row.title,
    mapVersion: row.map_version,
    crew: row.crew,
    localDate: row.local_date,
    zone: row.zone,
    phase: row.phase,
    revision: row.revision,
    options: optionRows.rows.map((option) => ({
      id: option.id,
      technician: option.technician,
      group: option.grp,
      mapVersion: option.map_version,
      windows: option.windows.map(([start, end]) => [start, end] as const),
      verifiedReturnBetween: option.verified_return,
      entries: option.entries,
      affected: Object.hasOwn(topology.groups, option.grp) ? (topology.groups[option.grp] ?? []) : [],
      createdAt: option.created_at.toISOString(),
    })),
  };
}

/** Throws a 409 when the incident's frozen map is no longer the verified current map. */
export async function assertMapCurrent(db: Sql, incident: Incident): Promise<void> {
  const current = await currentMapVersion(db, incident.buildingId, incident.service);
  if (current !== incident.mapVersion) {
    throw new AppError("stale_revision", "The building map changed since this case was planned. Ask for revised options.", incident.revision);
  }
}

export async function createIncident(
  db: Sql,
  ctx: SessionContext,
  input: { service: string; mapVersion: number; crew: string; title: string; localDate: string; reportIds: readonly string[]; id?: string },
): Promise<string> {
  authorize(ctx, { buildingId: ctx.membership.buildingId, crew: input.crew }, "incident");
  const buildingId = ctx.membership.buildingId;
  const current = await currentMapVersion(db, buildingId, input.service);
  if (current !== input.mapVersion) throw new AppError("stale_revision", "Use the current verified map version.");
  const id = input.id ?? `inc-${randomUUID()}`;
  await withTransaction(db, async (tx) => {
    await tx.query(
      "INSERT INTO incident (id, building_id, service, title, map_version, crew, local_date, phase, revision) VALUES ($1, $2, $3, $4, $5, $6, $7, 'Draft', 1)",
      [id, buildingId, input.service, input.title, input.mapVersion, input.crew, input.localDate],
    );
    for (const reportId of input.reportIds) await linkReport(tx, ctx, id, reportId);
  });
  return id;
}

/** Files a private report for the resident's own unit and suggests active cases for the same service. */
export async function createReport(
  db: Sql,
  ctx: SessionContext,
  input: { service: string; category: ReportCategory },
): Promise<{ report: { id: string; service: string; category: ReportCategory; status: "received" }; suggestions: { incidentId: string; title: string }[] }> {
  const { membership } = ctx;
  if (membership.role !== "resident" || !membership.unitCode) throw new AppError("forbidden", "Only residents can file a report.");
  if (!REPORT_CATEGORIES.includes(input.category)) throw badRequest("Unknown category.");
  if (!/^[a-z]{1,32}$/.test(input.service)) throw badRequest("Unknown service.");
  const id = `rep-${randomUUID()}`;
  await db.query("INSERT INTO report (id, building_id, author_unit, service, category) VALUES ($1, $2, $3, $4, $5)", [
    id,
    membership.buildingId,
    membership.unitCode,
    input.service,
    input.category,
  ]);
  const active = await db.query<{ id: string; title: string }>(
    "SELECT id, title FROM incident WHERE building_id = $1 AND service = $2 AND phase = ANY($3) ORDER BY created_at DESC LIMIT 5",
    [membership.buildingId, input.service, ACTIVE_PHASES],
  );
  return {
    report: { id, service: input.service, category: input.category, status: "received" },
    suggestions: active.rows.map((row) => ({ incidentId: row.id, title: row.title })),
  };
}

async function scopedIncident(db: Sql, ctx: SessionContext, incidentId: string) {
  const result = await db.query<{ building_id: string; crew: string }>("SELECT building_id, crew FROM incident WHERE id = $1", [incidentId]);
  const row = result.rows[0];
  if (!row) throw notFound();
  return { buildingId: row.building_id, crew: row.crew };
}

export async function linkReport(db: Sql, ctx: SessionContext, incidentId: string, reportId: string): Promise<void> {
  const scope = await scopedIncident(db, ctx, incidentId);
  authorize(ctx, scope, "link");
  const updated = await db.query(
    "UPDATE report SET incident_id = $1, linked_at = now(), detached_at = NULL WHERE id = $2 AND building_id = $3 RETURNING id",
    [incidentId, reportId, scope.buildingId],
  );
  if (updated.rows.length === 0) throw notFound();
  await db.query("INSERT INTO report_link_event (report_id, incident_id, action) VALUES ($1, $2, 'linked')", [reportId, incidentId]);
}

/** Detaches a report from its case. The report and its link history are kept for audit. */
export async function detachReport(db: Sql, ctx: SessionContext, incidentId: string, reportId: string): Promise<void> {
  const scope = await scopedIncident(db, ctx, incidentId);
  authorize(ctx, scope, "link");
  const updated = await db.query(
    "UPDATE report SET detached_at = now() WHERE id = $1 AND incident_id = $2 AND building_id = $3 AND detached_at IS NULL RETURNING id",
    [reportId, incidentId, scope.buildingId],
  );
  if (updated.rows.length === 0) throw notFound();
  await db.query("INSERT INTO report_link_event (report_id, incident_id, action) VALUES ($1, $2, 'detached')", [reportId, incidentId]);
}

/** Positive whole-minute windows inside one day, ordered and not overlapping. */
export function validateWindows(windows: readonly Window[]): void {
  if (windows.length === 0 || windows.length > 4) throw badRequest("An option needs one to four windows.");
  let previousEnd = -1;
  for (const [start, end] of windows) {
    if (!Number.isInteger(start) || !Number.isInteger(end)) throw badRequest("Windows use whole minutes.");
    if (start < 0 || end > MINUTES_PER_DAY || end <= start) throw badRequest("Each window must be a positive interval within the day.");
    if (start < previousEnd) throw badRequest("Windows must be ordered and must not overlap.");
    previousEnd = end;
  }
}

/**
 * Each option is one feasibility answer about private limits, so the number of options per case
 * is capped to bound how much a crew could learn by probing (D14).
 */
export const MAX_OPTIONS_PER_INCIDENT = 6;

/** Registers an immutable, technician-attributed option against the incident's frozen map. */
export async function registerOption(db: Sql, ctx: SessionContext, incidentId: string, input: OptionInput): Promise<WorkOption> {
  const incident = await loadIncident(db, incidentId);
  authorize(ctx, { buildingId: incident.buildingId, crew: incident.crew }, "option");
  if (!ID_PATTERN.test(input.id)) throw badRequest("Invalid option id.");
  validateWindows(input.windows);
  const topology = await loadTopology(db, incident.buildingId, incident.service, incident.mapVersion);
  let affected: string[];
  try {
    affected = resolveScope(topology, input.mapVersion, input.group);
  } catch (error) {
    if (error instanceof ScopeError && error.reason === "stale_map") throw new AppError("stale_revision", error.message, incident.revision);
    throw badRequest("Unknown dependency group for this map.");
  }
  const starts = new Set(input.windows.map(([start]) => start));
  for (const entry of input.entries) {
    if (!ID_PATTERN.test(entry.grantRef)) throw badRequest("Invalid grant reference.");
    if (!affected.includes(entry.unitCode)) throw badRequest("Entry is required only for affected units.");
    if (!starts.has(entry.start)) throw badRequest("Entry must start with a window.");
  }
  if (incident.options.length >= MAX_OPTIONS_PER_INCIDENT) {
    throw new AppError("invalid_transition", `A case holds at most ${MAX_OPTIONS_PER_INCIDENT} options. Ask the manager to review the existing ones.`, incident.revision);
  }
  if (incident.options.some((option) => option.id === input.id)) {
    throw new AppError("invalid_transition", "Options are immutable. Register a revised option under a new id.", incident.revision);
  }
  await withTransaction(db, async (tx) => {
    await requestGrants(
      tx,
      incident,
      input.entries.map((entry) => ({ ref: entry.grantRef, unitCode: entry.unitCode, start: entry.start })),
    );
    await tx.query(
      "INSERT INTO work_option (incident_id, id, technician, grp, map_version, windows, verified_return, entries) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      [incidentId, input.id, ctx.membership.id, input.group, input.mapVersion, JSON.stringify(input.windows), input.verifiedReturnBetween, JSON.stringify(input.entries)],
    );
  });
  const reloaded = await loadIncident(db, incidentId);
  const option = reloaded.options.find((candidate) => candidate.id === input.id);
  if (!option) throw new AppError("unavailable", "Option was not stored.");
  return option;
}
