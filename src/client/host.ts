import type { CaseProjection } from "@/server/projection";
import { visitId, visitOrdinal } from "@/server/views";
import type { HostData } from "@/ui/library";

export const BLOCKED_ID = "blocked";
export const CHECK_ID = "check";
export { visitId, visitOrdinal };

const REJECTION_TEXT: Readonly<Record<string, string>> = {
  cap_exceeded: "exceed a private household limit",
  awaiting_access: "wait for entry permission",
  invalid_package: "are incomplete",
};

function blockedSummary(projection: CaseProjection): string {
  const parts = Object.entries(projection.plan.rejections)
    .filter(([, count]) => (count ?? 0) > 0)
    .map(([code, count]) => `${count} ${count === 1 ? "option" : "options"} ${REJECTION_TEXT[code] ?? "cannot be used"}`);
  return parts.length > 0 ? `No authorized plan fits right now: ${parts.join("; ")}.` : "No authorized plan fits right now.";
}

/** Resolves every reference a generated program may use into the values the host displays. */
export function hostData(projection: CaseProjection, answered = false): HostData {
  const options = Object.fromEntries(
    projection.plan.choices.map((choice) => [
      choice.optionId,
      {
        id: choice.optionId,
        label: choice.label,
        homes: choice.homes,
        windows: choice.windows,
        longest: choice.longest,
        householdMinutes: choice.householdMinutes,
        visits: choice.visits,
        fits: choice.feasible,
        reason: choice.reason,
      },
    ]),
  );
  const slots = Object.fromEntries((projection.home?.grants ?? []).map((grant) => [grant.ref, { id: grant.ref, window: grant.window, status: grant.status }]));
  const visits = Object.fromEntries(
    (projection.work?.windows ?? []).map((window) => [visitId(window.ordinal), { id: visitId(window.ordinal), ordinal: window.ordinal, window: window.window, state: window.state }]),
  );
  return {
    options,
    slots,
    checks: { [CHECK_ID]: { id: CHECK_ID, question: `Is ${projection.incident.service} back in your home?`, answered } },
    blocked: { [BLOCKED_ID]: { id: BLOCKED_ID, summary: blockedSummary(projection) } },
    visits,
    workPaused: projection.incident.phase === "Paused",
  };
}

export const PHASE_TEXT: Readonly<Record<string, string>> = {
  Draft: "Waiting for crew options",
  Review: "Planned service · review",
  Blocked: "Blocked · no plan fits",
  Approved: "Approved",
  Working: "Work in progress",
  Paused: "Work paused",
  Verifying: "Checking homes",
  Closed: "Closed",
};
