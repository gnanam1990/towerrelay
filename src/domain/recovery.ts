/**
 * Restoration rules, free of storage. Visits run in order; each needs a recorded return of
 * service before the next starts; only a full set of returns opens household verification;
 * and a case closes only when every affected home has said its service is back.
 */

export type WindowState = "pending" | "started" | "restored" | "failed";
export type WorkAction = "start" | "restored" | "pause" | "complete";
export type Vote = "restored" | "still_out";

export type WorkResult =
  | { readonly states: readonly WindowState[]; readonly phase: "Working" | "Paused" | "Verifying" }
  | { readonly error: string };

function replace(states: readonly WindowState[], index: number, state: WindowState): WindowState[] {
  return states.map((current, position) => (position === index ? state : current));
}

export function nextWork(states: readonly WindowState[], action: WorkAction, ordinal: number): WorkResult {
  const current = states[ordinal];
  if (current === undefined) return { error: "There is no such visit in the approved plan." };
  const earlier = states.slice(0, ordinal);
  switch (action) {
    case "start": {
      if (current !== "pending") return { error: "This visit has already started." };
      const first = states.indexOf("pending");
      if (first !== ordinal) return { error: "Start the earlier visit first." };
      if (earlier.some((state) => state !== "restored")) return { error: "Record that service returned before the next visit." };
      return { states: replace(states, ordinal, "started"), phase: "Working" };
    }
    case "restored":
      if (current !== "started" && current !== "failed") return { error: "Only a visit in progress or paused can record a return." };
      return { states: replace(states, ordinal, "restored"), phase: states.some((state, index) => index !== ordinal && state === "failed") ? "Paused" : "Working" };
    case "pause":
      if (current !== "started") return { error: "Only a visit in progress can be paused." };
      return { states: replace(states, ordinal, "failed"), phase: "Paused" };
    case "complete":
      if (ordinal !== states.length - 1) return { error: "Complete the job from its last visit." };
      if (states.some((state) => state !== "restored")) return { error: "Every visit needs a recorded return before the job is complete." };
      return { states, phase: "Verifying" };
  }
}

export interface Tally {
  readonly total: number;
  readonly confirmed: readonly string[];
  readonly stillOut: readonly string[];
  readonly unknown: readonly string[];
  readonly canClose: boolean;
}

/** No reply stays unknown; it is never counted as restored. */
export function tally(affected: readonly string[], votes: ReadonlyMap<string, Vote>): Tally {
  const confirmed = affected.filter((unit) => votes.get(unit) === "restored");
  const stillOut = affected.filter((unit) => votes.get(unit) === "still_out");
  const unknown = affected.filter((unit) => !votes.has(unit));
  return { total: affected.length, confirmed, stillOut, unknown, canClose: affected.length > 0 && confirmed.length === affected.length };
}
