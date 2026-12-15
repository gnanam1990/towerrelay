import { nextWork, tally, type Tally, type Vote, type WindowState, type WorkAction } from "@/domain/recovery";
import type { SessionContext } from "./auth";
import type { Sql } from "./db";
import { AppError, forbidden } from "./errors";
import type { Incident, Phase, Window } from "./incidents";
import { loadPlan } from "./plan";

export interface ApprovedPlan {
  readonly id: number;
  readonly optionId: string;
  readonly affected: readonly string[];
  readonly windows: readonly Window[];
}

export interface FollowUpView {
  readonly unit: string;
  readonly openedRevision: number;
}

export async function currentApproval(db: Sql, incident: Incident): Promise<ApprovedPlan | null> {
  const result = await db.query<{ id: number; option_id: string; affected: string[] }>(
    "SELECT id, option_id, affected FROM approval WHERE incident_id = $1 AND superseded_at IS NULL",
    [incident.id],
  );
  const row = result.rows[0];
  if (!row) return null;
  const option = incident.options.find((candidate) => candidate.id === row.option_id);
  return { id: row.id, optionId: row.option_id, affected: row.affected, windows: option?.windows ?? [] };
}

export async function readWorkStates(db: Sql, approval: ApprovedPlan): Promise<WindowState[]> {
  const result = await db.query<{ ordinal: number; state: WindowState }>("SELECT ordinal, state FROM work_log WHERE approval_id = $1", [approval.id]);
  const byOrdinal = new Map(result.rows.map((row) => [row.ordinal, row.state]));
  return approval.windows.map((_, ordinal) => byOrdinal.get(ordinal) ?? "pending");
}

/** Does the approved plan still fit every household and have every entry it needs? */
export async function approvalFits(db: Sql, incident: Incident, approval: ApprovedPlan): Promise<boolean> {
  const plan = await loadPlan(db, incident);
  return plan.choices.some((choice) => choice.optionId === approval.optionId && choice.feasible);
}

function invalid(incident: Incident, message: string): AppError {
  return new AppError("invalid_transition", message, incident.revision);
}

const WORK_PHASES: readonly Phase[] = ["Approved", "Working", "Paused"];

export async function recordWork(tx: Sql, incident: Incident, ordinal: number, action: WorkAction, revision: number): Promise<Phase> {
  const approval = await currentApproval(tx, incident);
  if (!approval || !WORK_PHASES.includes(incident.phase)) throw invalid(incident, "Work can only be recorded for an approved plan.");
  const states = await readWorkStates(tx, approval);
  const result = nextWork(states, action, ordinal);
  if ("error" in result) throw invalid(incident, result.error);
  const fits = await approvalFits(tx, incident, approval);
  if (action === "start" && !fits) throw invalid(incident, "Entry permission changed. The remaining work needs the manager's review before it starts.");
  for (const [index, state] of result.states.entries()) {
    if (state === states[index]) continue;
    await tx.query(
      `INSERT INTO work_log (approval_id, ordinal, state, revision) VALUES ($1, $2, $3, $4)
       ON CONFLICT (approval_id, ordinal) DO UPDATE SET state = EXCLUDED.state, revision = EXCLUDED.revision`,
      [approval.id, index, state, revision],
    );
  }
  await tx.query("INSERT INTO work_history (approval_id, ordinal, action, revision) VALUES ($1, $2, $3, $4)", [approval.id, ordinal, action, revision]);
  return result.phase === "Working" && !fits ? "Paused" : result.phase;
}

/** Phase of a job in progress after a consent change: lost entry pauses it, regained entry resumes it. */
export async function workPhaseAfterChange(tx: Sql, incident: Incident): Promise<Phase> {
  const approval = await currentApproval(tx, incident);
  if (!approval) return incident.phase;
  if (!(await approvalFits(tx, incident, approval))) return "Paused";
  const states = await readWorkStates(tx, approval);
  return states.includes("failed") ? "Paused" : "Working";
}

export async function readVotes(db: Sql, approval: ApprovedPlan): Promise<Map<string, Vote>> {
  const result = await db.query<{ unit_code: string; status: Vote }>("SELECT unit_code, status FROM recovery_vote WHERE approval_id = $1", [approval.id]);
  return new Map(result.rows.map((row) => [row.unit_code, row.status]));
}

export async function readFollowUps(db: Sql, approval: ApprovedPlan): Promise<FollowUpView[]> {
  const result = await db.query<{ unit_code: string; opened_revision: number }>(
    "SELECT unit_code, opened_revision FROM follow_up WHERE approval_id = $1 AND resolved_revision IS NULL ORDER BY id",
    [approval.id],
  );
  return result.rows.map((row) => ({ unit: row.unit_code, openedRevision: row.opened_revision }));
}

const ANSWER_PHASES: readonly Phase[] = ["Verifying", "Closed"];

export async function recordRecovery(tx: Sql, ctx: SessionContext, incident: Incident, status: Vote, revision: number): Promise<Phase> {
  const approval = await currentApproval(tx, incident);
  if (!approval || !ANSWER_PHASES.includes(incident.phase)) throw invalid(incident, "Recovery answers open once the crew completes the work.");
  const unit = ctx.membership.unitCode;
  if (!unit || !approval.affected.includes(unit)) throw forbidden();
  await tx.query(
    `INSERT INTO recovery_vote (approval_id, unit_code, status, revision) VALUES ($1, $2, $3, $4)
     ON CONFLICT (approval_id, unit_code) DO UPDATE SET status = EXCLUDED.status, revision = EXCLUDED.revision`,
    [approval.id, unit, status, revision],
  );
  await tx.query("INSERT INTO recovery_history (incident_id, approval_id, unit_code, status, revision) VALUES ($1, $2, $3, $4, $5)", [
    incident.id,
    approval.id,
    unit,
    status,
    revision,
  ]);
  if (status === "still_out") {
    await tx.query(
      `INSERT INTO follow_up (approval_id, unit_code, opened_revision) VALUES ($1, $2, $3)
       ON CONFLICT (approval_id, unit_code) WHERE resolved_revision IS NULL DO NOTHING`,
      [approval.id, unit, revision],
    );
    return "Verifying";
  }
  await tx.query("UPDATE follow_up SET resolved_revision = $3 WHERE approval_id = $1 AND unit_code = $2 AND resolved_revision IS NULL", [approval.id, unit, revision]);
  return incident.phase;
}

export async function closeCase(tx: Sql, incident: Incident): Promise<Phase> {
  const approval = await currentApproval(tx, incident);
  if (!approval || incident.phase !== "Verifying") throw invalid(incident, "Only a case being verified can be closed.");
  const result: Tally = tally(approval.affected, await readVotes(tx, approval));
  if (!result.canClose) {
    throw invalid(incident, `${result.confirmed.length} of ${result.total} homes have confirmed. The case stays open until every home says service is back.`);
  }
  return "Closed";
}
