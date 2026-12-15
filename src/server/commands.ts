import { createHash, randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { z } from "zod/v4";
import type { PlanResult } from "@/domain/rank";
import { authorize, type Action, type SessionContext } from "./auth";
import { setAccess, setLimit } from "./consent";
import type { Sql } from "./db";
import { AppError, badRequest, forbidden, notFound } from "./errors";
import { publish } from "./events";
import { assertMapCurrent, loadIncident, registerOption, type Incident, type Phase } from "./incidents";
import { loadPlan } from "./plan";
import { closeCase, recordRecovery, recordWork, workPhaseAfterChange } from "./recovery";

const REF = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const REVISION = z.number().int().min(0);
const WINDOW = z.tuple([z.number().int(), z.number().int()]);

/** The wire commands. Every object is strict: unknown fields are rejected. */
export const commandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("limit"), expectedRevision: REVISION, minutes: z.number().int().min(1).max(1440).nullable() }).strict(),
  z.object({ kind: z.literal("access"), expectedRevision: REVISION, grantRef: REF, status: z.enum(["granted", "withdrawn"]) }).strict(),
  z.object({ kind: z.literal("approve"), expectedRevision: REVISION, optionId: REF, mapVersion: z.number().int().min(0) }).strict(),
  z.object({ kind: z.literal("work"), expectedRevision: REVISION, ordinal: z.number().int().min(0).max(3), action: z.enum(["start", "restored", "pause", "complete"]) }).strict(),
  z.object({ kind: z.literal("recovery"), expectedRevision: REVISION, status: z.enum(["restored", "still_out"]) }).strict(),
  z.object({ kind: z.literal("close"), expectedRevision: REVISION }).strict(),
  z
    .object({
      kind: z.literal("option"),
      expectedRevision: REVISION,
      option: z
        .object({
          id: REF,
          group: REF,
          mapVersion: z.number().int().min(0),
          windows: z.array(WINDOW).min(1).max(4),
          verifiedReturnBetween: z.boolean(),
          entries: z.array(z.object({ grantRef: REF, unitCode: REF, start: z.number().int() }).strict()).max(48),
        })
        .strict(),
    })
    .strict(),
]);

export type Command = z.infer<typeof commandSchema>;
export type CommandKind = Command["kind"];

export interface Receipt {
  readonly incidentId: string;
  readonly eventId: string;
  readonly revision: number;
  readonly phase: Phase;
}

const ACTION_FOR: Readonly<Record<CommandKind, Action>> = {
  limit: "limit",
  access: "access",
  approve: "approve",
  option: "option",
  work: "work",
  recovery: "recovery",
  close: "close",
};

const KEY = /^[A-Za-z0-9_-]{1,128}$/;

function parseCommand(raw: unknown): Command {
  const parsed = commandSchema.safeParse(raw);
  if (!parsed.success) throw badRequest("The request does not match a known command.");
  return parsed.data;
}

function hashBody(command: Command): string {
  return createHash("sha256").update(JSON.stringify(command)).digest("hex");
}

interface ActiveApproval {
  readonly optionId: string;
  readonly affected: readonly string[];
}

async function activeApproval(tx: Sql, incidentId: string): Promise<ActiveApproval | null> {
  const result = await tx.query<{ option_id: string; affected: string[] }>(
    "SELECT option_id, affected FROM approval WHERE incident_id = $1 AND superseded_at IS NULL",
    [incidentId],
  );
  const row = result.rows[0];
  return row ? { optionId: row.option_id, affected: row.affected } : null;
}

async function issueNotices(
  tx: Sql,
  incidentId: string,
  revision: number,
  optionId: string,
  units: readonly string[],
  kind: "planned" | "changed" | "cancelled",
): Promise<void> {
  for (const unit of units) {
    await tx.query("INSERT INTO notice (incident_id, unit_code, revision, kind, option_id) VALUES ($1, $2, $3, $4, $5)", [incidentId, unit, revision, kind, optionId]);
  }
}

async function supersede(tx: Sql, incidentId: string, revision: number, approval: ActiveApproval): Promise<void> {
  await tx.query("UPDATE approval SET superseded_at = now() WHERE incident_id = $1 AND superseded_at IS NULL", [incidentId]);
  await issueNotices(tx, incidentId, revision, approval.optionId, approval.affected, "cancelled");
}

const PLANNING: readonly Phase[] = ["Draft", "Review", "Blocked"];

/** Phase after a change that is not an approval. An approved plan that no longer fits is superseded. */
async function nextPhase(tx: Sql, incident: Incident, plan: PlanResult, revision: number): Promise<Phase> {
  const replanned: Phase = plan.recommended ? "Review" : "Blocked";
  if (PLANNING.includes(incident.phase)) return incident.options.length === 0 ? "Draft" : replanned;
  if (incident.phase === "Working" || incident.phase === "Paused") return workPhaseAfterChange(tx, incident);
  if (incident.phase !== "Approved") return incident.phase;
  const approval = await activeApproval(tx, incident.id);
  const stillFits = approval !== null && plan.choices.some((choice) => choice.optionId === approval.optionId && choice.feasible);
  if (stillFits) return "Approved";
  if (approval) await supersede(tx, incident.id, revision, approval);
  return replanned;
}

async function approve(
  tx: Sql,
  ctx: SessionContext,
  incident: Incident,
  command: Extract<Command, { kind: "approve" }>,
  revision: number,
): Promise<Phase> {
  // A paused job may move to a revised plan; the earlier approval and its visits stay in history.
  if (!["Review", "Blocked", "Approved", "Paused"].includes(incident.phase)) {
    throw new AppError("invalid_transition", "This case cannot be approved in its current phase.", incident.revision);
  }
  if (command.mapVersion !== incident.mapVersion) throw new AppError("stale_revision", "The plan was made for another map version.", incident.revision);
  await assertMapCurrent(tx, incident);
  const option = incident.options.find((candidate) => candidate.id === command.optionId);
  if (!option) throw notFound();
  const plan = await loadPlan(tx, incident);
  const choice = plan.choices.find((candidate) => candidate.optionId === command.optionId);
  if (!choice?.feasible) {
    throw new AppError("infeasible", "This plan does not fit every household or still needs access. Choose a feasible plan.", incident.revision);
  }
  const previous = await activeApproval(tx, incident.id);
  if (previous) await supersede(tx, incident.id, revision, previous);
  await tx.query("INSERT INTO approval (incident_id, revision, option_id, map_version, affected, approved_by) VALUES ($1, $2, $3, $4, $5, $6)", [
    incident.id,
    revision,
    option.id,
    option.mapVersion,
    JSON.stringify(option.affected),
    ctx.membership.id,
  ]);
  const noticed = await tx.query<{ unit_code: string }>("SELECT DISTINCT unit_code FROM notice WHERE incident_id = $1", [incident.id]);
  const before = new Set(noticed.rows.map((row) => row.unit_code));
  await issueNotices(tx, incident.id, revision, option.id, option.affected.filter((unit) => !before.has(unit)), "planned");
  await issueNotices(tx, incident.id, revision, option.id, option.affected.filter((unit) => before.has(unit)), "changed");
  return "Approved";
}

async function apply(tx: Sql, ctx: SessionContext, incident: Incident, command: Command, revision: number): Promise<Phase> {
  switch (command.kind) {
    case "limit":
      await setLimit(tx, ctx, incident.id, command.minutes);
      break;
    case "access":
      await setAccess(tx, ctx, incident.id, command.grantRef, command.status);
      break;
    case "option":
      await registerOption(tx, ctx, incident.id, command.option);
      break;
    case "approve":
      return approve(tx, ctx, incident, command, revision);
    case "work":
      return recordWork(tx, incident, command.ordinal, command.action, revision);
    case "recovery":
      return recordRecovery(tx, ctx, incident, command.status, revision);
    case "close":
      return closeCase(tx, incident);
  }
  const updated = await loadIncident(tx, incident.id);
  return nextPhase(tx, updated, await loadPlan(tx, updated), revision);
}

async function findReceipt(tx: Sql, ctx: SessionContext, key: string): Promise<{ bodyHash: string; incidentId: string; receipt: Receipt } | null> {
  const result = await tx.query<{ body_hash: string; incident_id: string; receipt: Receipt }>(
    "SELECT body_hash, incident_id, receipt FROM command_receipt WHERE membership_id = $1 AND idem_key = $2",
    [ctx.membership.id, key],
  );
  const row = result.rows[0];
  return row ? { bodyHash: row.body_hash, incidentId: row.incident_id, receipt: row.receipt } : null;
}

/**
 * The single write path for coordination: lock the case, authorize, dedupe, compare revision,
 * apply, recompute, then record revision, audit event and receipt in one transaction. The
 * revision event is published only after commit.
 */
export async function executeCommand(db: PGlite, ctx: SessionContext, incidentId: string, raw: unknown, idempotencyKey: string): Promise<Receipt> {
  if (!KEY.test(idempotencyKey)) throw badRequest("A valid Idempotency-Key is required.");
  const command = parseCommand(raw);
  const bodyHash = hashBody(command);
  const result = await db.transaction(async (tx) => {
    const scope = await tx.query<{ building_id: string; crew: string }>("SELECT building_id, crew FROM incident WHERE id = $1 FOR UPDATE", [incidentId]);
    const row = scope.rows[0];
    if (!row) throw notFound();
    authorize(ctx, { buildingId: row.building_id, crew: row.crew }, ACTION_FOR[command.kind]);
    if (command.kind === "approve" && ctx.membership.role !== "manager") throw forbidden();

    const prior = await findReceipt(tx, ctx, idempotencyKey);
    if (prior) {
      if (prior.bodyHash !== bodyHash || prior.incidentId !== incidentId) {
        throw new AppError("idempotency_mismatch", "This Idempotency-Key was already used for a different request.");
      }
      return { receipt: prior.receipt, fresh: false };
    }

    const incident = await loadIncident(tx, incidentId);
    if (command.expectedRevision !== incident.revision) {
      throw new AppError("stale_revision", "The case changed. Review the latest version and try again.", incident.revision);
    }
    const revision = incident.revision + 1;
    const phase = await apply(tx, ctx, incident, command, revision);
    const eventId = `evt-${randomUUID()}`;
    await tx.query("UPDATE incident SET revision = $2, phase = $3 WHERE id = $1", [incidentId, revision, phase]);
    await tx.query("INSERT INTO incident_event (id, incident_id, revision, kind, actor_role, phase) VALUES ($1, $2, $3, $4, $5, $6)", [
      eventId,
      incidentId,
      revision,
      command.kind,
      ctx.membership.role,
      phase,
    ]);
    const receipt: Receipt = { incidentId, eventId, revision, phase };
    await tx.query("INSERT INTO command_receipt (membership_id, idem_key, incident_id, kind, body_hash, receipt) VALUES ($1, $2, $3, $4, $5, $6)", [
      ctx.membership.id,
      idempotencyKey,
      incidentId,
      command.kind,
      bodyHash,
      JSON.stringify(receipt),
    ]);
    return { receipt, fresh: true };
  });
  if (result.fresh) publish(incidentId, { eventId: result.receipt.eventId, revision: result.receipt.revision });
  return result.receipt;
}
