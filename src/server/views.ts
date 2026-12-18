import type { ViewContext, ViewFacts } from "./generate";
import type { CaseProjection } from "./projection";

export const BLOCKED_ID = "blocked";
export const CHECK_ID = "check";
const MAX_IDS = 12;
const WORK_PHASES: readonly string[] = ["Approved", "Working", "Paused"];
const PLAN_PHASES: readonly string[] = ["Draft", "Review", "Blocked", "Approved", "Paused"];

export const visitId = (ordinal: number): string => `visit-${ordinal}`;

/** The visit ordinal behind a work-panel reference, or null when it is not one. */
export function visitOrdinal(id: string): number | null {
  const match = /^visit-(\d{1,2})$/.exec(id);
  return match ? Number(match[1]) : null;
}

/** Option facts as the member's projection already shows them; the crew's reasons are masked there. */
function optionFacts(projection: CaseProjection): ViewFacts["options"] {
  return projection.plan.choices.slice(0, MAX_IDS).map((choice) => ({
    id: choice.optionId,
    label: choice.label,
    visits: choice.visits,
    longestMinutes: choice.longest,
    homes: choice.homes,
    fits: choice.feasible,
    reason: choice.reason,
  }));
}

function residentContext(projection: CaseProjection, base: Pick<ViewContext, "revision" | "role">): ViewContext | null {
  const home = projection.home;
  if (!home) return null;
  const phase = projection.incident.phase;
  if (home.recovery.canAnswer) {
    return { ...base, panel: "recovery", allowedIds: [CHECK_ID], actions: ["openCheck"], feasibleIds: [], facts: { phase, answered: home.recovery.status !== null } };
  }
  const grants = home.grants.slice(0, MAX_IDS);
  if (grants.length === 0) return null;
  return {
    ...base,
    panel: "access",
    allowedIds: grants.map((grant) => grant.ref),
    actions: ["pickSlot"],
    feasibleIds: [],
    // Only this home's own visits: no limit, no unit code, no other household.
    facts: { phase, slots: grants.map((grant) => ({ id: grant.ref, window: grant.window, status: grant.status })) },
  };
}

function workContext(projection: CaseProjection, base: Pick<ViewContext, "revision" | "role">): ViewContext | null {
  const windows = (projection.work?.windows ?? []).slice(0, MAX_IDS);
  if (windows.length === 0) return null;
  return {
    ...base,
    panel: "work",
    allowedIds: windows.map((window) => visitId(window.ordinal)),
    actions: ["work"],
    feasibleIds: [],
    facts: { phase: projection.incident.phase, visits: windows.map((window) => ({ id: visitId(window.ordinal), window: window.window, state: window.state })) },
  };
}

/**
 * The view request for one member, derived only from their authorized projection. IDs are
 * ordered primary first. Facts carry only what that member's own screen already shows.
 */
export function buildViewContext(projection: CaseProjection): ViewContext | null {
  const { incident, plan, role } = projection;
  const base = { revision: incident.revision, role } as const;
  if (role === "resident") return residentContext(projection, base);
  if (role === "crew" && projection.approval && WORK_PHASES.includes(incident.phase)) return workContext(projection, base);
  if (!PLAN_PHASES.includes(incident.phase)) return null;
  const facts = { phase: incident.phase, options: optionFacts(projection) };
  const feasibleIds = plan.choices.filter((choice) => choice.feasible).map((choice) => choice.optionId);
  if (feasibleIds.length === 0) {
    if (plan.choices.length === 0) return null;
    return { ...base, panel: "blocked", allowedIds: [BLOCKED_ID], actions: role === "manager" ? ["requestOptions"] : [], feasibleIds: [], facts };
  }
  const ordered = plan.choices.map((choice) => choice.optionId).slice(0, MAX_IDS);
  const canReview = role === "manager" && incident.phase !== "Approved";
  return { ...base, panel: "comparison", allowedIds: ordered, actions: canReview ? ["review"] : [], feasibleIds, facts };
}
