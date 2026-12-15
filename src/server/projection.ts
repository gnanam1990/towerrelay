import type { RejectionCode } from "@/domain/rank";
import { formatWindow } from "@/domain/time";
import { authorize, type Role, type SessionContext } from "./auth";
import { readAccessOverview, readOwnConsent, type OwnGrant } from "./consent";
import { withTransaction, type Sql } from "./db";
import { notFound } from "./errors";
import { loadIncident, type Phase, type WorkOption } from "./incidents";
import { loadPlan } from "./plan";
import type { Vote, WindowState } from "@/domain/recovery";
import { tally } from "@/domain/recovery";
import { currentApproval, readFollowUps, readVotes, readWorkStates, type FollowUpView } from "./recovery";

export interface UnitEntry {
  readonly code: string;
  readonly floor: number;
  readonly position: string;
}

export interface UnitDirectory {
  readonly buildingName: string;
  readonly zone: string;
  readonly units: readonly UnitEntry[];
}

/**
 * Units a member may see in their building: every unit for managers and crew, only their
 * own unit for a resident. Another building is not found.
 */
export async function readUnitDirectory(db: Sql, ctx: SessionContext, buildingId: string): Promise<UnitDirectory> {
  const { membership } = ctx;
  if (membership.buildingId !== buildingId) throw notFound();
  const building = await db.query<{ name: string; zone: string }>("SELECT name, zone FROM building WHERE id = $1", [buildingId]);
  const row = building.rows[0];
  if (!row) throw notFound();
  const units =
    membership.role === "resident"
      ? await db.query<UnitEntry>("SELECT code, floor, position FROM unit WHERE building_id = $1 AND code = $2", [buildingId, membership.unitCode])
      : await db.query<UnitEntry>("SELECT code, floor, position FROM unit WHERE building_id = $1 ORDER BY floor, position", [buildingId]);
  return { buildingName: row.name, zone: row.zone, units: units.rows };
}

/* ------------------------------------------------------------------ */
/* Case projection: the only read model the API and pages use.         */
/* ------------------------------------------------------------------ */

export interface ChoiceView {
  readonly optionId: string;
  readonly label: string;
  readonly windows: string;
  readonly homes: number;
  readonly householdMinutes: number;
  readonly longest: number;
  readonly visits: number;
  readonly feasible: boolean;
  /** Aggregate reason category only; never a unit or a limit. */
  readonly reason: string;
}

export interface PlanView {
  readonly recommended: string | null;
  readonly rejections: Readonly<Partial<Record<RejectionCode, number>>>;
  readonly choices: readonly ChoiceView[];
}

export interface ApprovalView {
  readonly optionId: string;
  readonly revision: number;
  readonly approvedAt: string;
  readonly affectedCount: number;
}

export interface BuildingUnitView {
  readonly code: string;
  readonly floor: number;
  readonly position: string;
  readonly affected: boolean;
  readonly access: "requested" | "granted" | "withdrawn" | null;
  /** During verification only: the home's answer, or unknown when it has not replied. */
  readonly recovery: Vote | "unknown" | null;
}

export interface WorkView {
  readonly windows: readonly { readonly ordinal: number; readonly window: string; readonly state: WindowState }[];
}

export interface RecoveryView {
  readonly total: number;
  readonly confirmed: number;
  readonly stillOut: readonly string[];
  readonly unknown: readonly string[];
  readonly followUps: readonly FollowUpView[];
}

export interface HomeView {
  readonly unitCode: string;
  readonly affected: boolean;
  readonly limitMinutes: number | null;
  readonly windows: readonly string[];
  readonly grants: readonly OwnGrant[];
  readonly notices: readonly { kind: string; revision: number }[];
  readonly recovery: { readonly status: Vote | null; readonly canAnswer: boolean };
}

export interface CaseProjection {
  readonly role: Role;
  readonly incident: {
    readonly id: string;
    readonly title: string;
    readonly service: string;
    readonly phase: Phase;
    readonly revision: number;
    readonly localDate: string;
    readonly zone: string;
    readonly mapVersion: number;
    readonly buildingName: string;
  };
  readonly plan: PlanView;
  readonly approval: ApprovalView | null;
  /** Managers and crew only. */
  readonly building?: { readonly floors: number; readonly positions: readonly string[]; readonly units: readonly BuildingUnitView[]; readonly focusOptionId: string | null };
  /** Managers and crew only, once a plan is approved. */
  readonly work?: WorkView;
  /** Managers and crew only, during verification. */
  readonly recovery?: RecoveryView;
  /** Residents only: their own home and nothing else. */
  readonly home?: HomeView;
}

const REASON_TEXT: Readonly<Record<RejectionCode, string>> = {
  cap_exceeded: "Exceeds a private household limit",
  awaiting_access: "Waiting for entry permission",
  invalid_package: "Option is incomplete",
};

function labelFor(option: WorkOption, all: readonly WorkOption[]): string {
  if (option.group === "ALL") return "Whole building";
  const base = option.windows.length === 1 ? "One visit" : `${option.windows.length === 2 ? "Two" : option.windows.length} visits`;
  const twins = all.filter((other) => other.group !== "ALL" && other.windows.length === option.windows.length);
  if (twins.length <= 1) return base;
  const last = option.windows[option.windows.length - 1];
  return twins[0]?.id === option.id || !last ? base : `${base}, later`;
}

function windowsText(option: WorkOption): string {
  return option.windows.map((window) => formatWindow(window)).join(", ");
}

async function readApproval(db: Sql, incidentId: string): Promise<ApprovalView | null> {
  const result = await db.query<{ option_id: string; revision: number; approved_at: Date; affected: string[] }>(
    "SELECT option_id, revision, approved_at, affected FROM approval WHERE incident_id = $1 AND superseded_at IS NULL",
    [incidentId],
  );
  const row = result.rows[0];
  return row ? { optionId: row.option_id, revision: row.revision, approvedAt: row.approved_at.toISOString(), affectedCount: row.affected.length } : null;
}

/** The authorized projection of one case for the signed-in member. */
/**
 * Reads the whole projection in one transaction, so the revision, plan, votes and follow-ups all
 * come from the same committed state and never mix two revisions.
 */
export function readProjection(db: Sql, ctx: SessionContext, incidentId: string): Promise<CaseProjection> {
  return withTransaction(db, (tx) => readProjectionIn(tx, ctx, incidentId));
}

async function readProjectionIn(db: Sql, ctx: SessionContext, incidentId: string): Promise<CaseProjection> {
  const incident = await loadIncident(db, incidentId);
  authorize(ctx, { buildingId: incident.buildingId, crew: incident.crew }, "read");
  const building = await db.query<{ name: string }>("SELECT name FROM building WHERE id = $1", [incident.buildingId]);
  const result = await loadPlan(db, incident);
  const approval = await readApproval(db, incidentId);
  const byId = new Map(incident.options.map((option) => [option.id, option]));
  const focusId = approval?.optionId ?? result.recommended;
  const focus = focusId ? byId.get(focusId) : undefined;
  const role = ctx.membership.role;
  const approvedPlan = approval ? await currentApproval(db, incident) : null;
  const verifying = incident.phase === "Verifying" || incident.phase === "Closed";
  const votes = approvedPlan && verifying ? await readVotes(db, approvedPlan) : new Map<string, Vote>();

  const choices: ChoiceView[] = result.choices.flatMap((choice) => {
    const option = byId.get(choice.optionId);
    if (!option) return [];
    const reason = choice.reasons.map((code) => REASON_TEXT[code]).join("; ");
    return [
      {
        optionId: choice.optionId,
        label: labelFor(option, incident.options),
        windows: windowsText(option),
        homes: choice.homes,
        householdMinutes: choice.householdMinutes,
        longest: choice.longest,
        visits: choice.visits,
        feasible: choice.feasible,
        reason,
      },
    ];
  });

  const base = {
    role,
    incident: {
      id: incident.id,
      title: incident.title,
      service: incident.service,
      phase: incident.phase,
      revision: incident.revision,
      localDate: incident.localDate,
      zone: incident.zone,
      mapVersion: incident.mapVersion,
      buildingName: building.rows[0]?.name ?? "",
    },
    approval,
  };

  if (role === "resident") {
    const consent = await readOwnConsent(db, ctx, incidentId);
    const affected = focus?.affected.includes(consent.unitCode) ?? false;
    const notices = await db.query<{ kind: string; revision: number }>(
      "SELECT kind, revision FROM notice WHERE incident_id = $1 AND unit_code = $2 ORDER BY id",
      [incidentId, consent.unitCode],
    );
    // Residents see only the approved schedule for their own home: no options, no other homes,
    // no rejection reasons and no windows before the manager approves.
    const approved = approval ? byId.get(approval.optionId) : undefined;
    const scheduled = approved?.affected.includes(consent.unitCode) ?? false;
    return {
      ...base,
      plan: { recommended: null, rejections: {}, choices: [] },
      home: {
        unitCode: consent.unitCode,
        affected,
        limitMinutes: consent.limitMinutes,
        windows: scheduled && approved ? approved.windows.map((window) => formatWindow(window)) : [],
        grants: consent.grants,
        notices: notices.rows,
        recovery: {
          status: consent.unitCode ? (votes.get(consent.unitCode) ?? null) : null,
          canAnswer: verifying && scheduled,
        },
      },
    };
  }

  const directory = await readUnitDirectory(db, ctx, incident.buildingId);
  const access = await readAccessOverview(db, ctx, incidentId);
  const accessByUnit = new Map<string, BuildingUnitView["access"]>();
  for (const row of access) {
    const needed = focus?.entries.some((entry) => entry.grantRef === row.ref) ?? false;
    if (needed || !accessByUnit.has(row.unitCode)) accessByUnit.set(row.unitCode, row.status);
  }
  const affected = new Set(focus?.affected ?? []);
  const work: WorkView | undefined = approvedPlan
    ? {
        windows: (await readWorkStates(db, approvedPlan)).map((state, ordinal) => ({
          ordinal,
          window: formatWindow(approvedPlan.windows[ordinal] ?? [0, 0]),
          state,
        })),
      }
    : undefined;
  let recovery: RecoveryView | undefined;
  // Household answers and follow-ups are the manager's alone; the crew sees only the job (PRD §3).
  if (approvedPlan && verifying && role === "manager") {
    const counts = tally(approvedPlan.affected, votes);
    recovery = {
      total: counts.total,
      confirmed: counts.confirmed.length,
      stillOut: counts.stillOut,
      unknown: counts.unknown,
      followUps: await readFollowUps(db, approvedPlan),
    };
  }
  const unitRecovery = (code: string): BuildingUnitView["recovery"] =>
    role === "manager" && verifying && affected.has(code) ? (votes.get(code) ?? "unknown") : null;
  return {
    ...base,
    // Only the manager, who approves, sees why an option is rejected. The crew sees which options
    // fit, never whether a private limit was the reason (D14).
    plan:
      role === "manager"
        ? { recommended: result.recommended, rejections: result.rejections, choices }
        : { recommended: result.recommended, rejections: {}, choices: choices.map((choice) => ({ ...choice, reason: choice.feasible ? "" : "Not usable yet" })) },
    building: {
      floors: Math.max(...directory.units.map((unit) => unit.floor)),
      positions: [...new Set(directory.units.map((unit) => unit.position))].sort(),
      focusOptionId: focusId ?? null,
      units: directory.units.map((unit) => ({
        ...unit,
        affected: affected.has(unit.code),
        access: accessByUnit.get(unit.code) ?? null,
        recovery: unitRecovery(unit.code),
      })),
    },
    ...(work ? { work } : {}),
    ...(recovery ? { recovery } : {}),
  };
}
