import type { ViewContext } from "./generate";
import type { CaseProjection } from "./projection";

export const BLOCKED_ID = "blocked";
export const CHECK_ID = "check";
const MAX_IDS = 12;

/**
 * The view request for one member, derived only from their authorized projection. IDs are
 * ordered primary first; the model never receives figures, units or reasons.
 */
export function buildViewContext(projection: CaseProjection): ViewContext | null {
  const { incident, plan, role } = projection;
  const base = { revision: incident.revision, role } as const;
  if (role === "resident") {
    const home = projection.home;
    if (!home) return null;
    if (incident.phase === "Verifying" && home.affected) {
      return { ...base, panel: "recovery", allowedIds: [CHECK_ID], actions: ["openCheck"], feasibleIds: [] };
    }
    const slots = home.grants.map((grant) => grant.ref).slice(0, MAX_IDS);
    if (slots.length === 0) return null;
    return { ...base, panel: "access", allowedIds: slots, actions: ["pickSlot"], feasibleIds: [] };
  }
  if (!["Draft", "Review", "Blocked", "Approved"].includes(incident.phase)) return null;
  const feasibleIds = plan.choices.filter((choice) => choice.feasible).map((choice) => choice.optionId);
  if (feasibleIds.length === 0) {
    if (plan.choices.length === 0) return null;
    return { ...base, panel: "blocked", allowedIds: [BLOCKED_ID], actions: role === "manager" ? ["requestOptions"] : [], feasibleIds: [] };
  }
  const ordered = plan.choices.map((choice) => choice.optionId).slice(0, MAX_IDS);
  const canReview = role === "manager" && incident.phase !== "Approved";
  return { ...base, panel: "comparison", allowedIds: ordered, actions: canReview ? ["review"] : [], feasibleIds };
}
