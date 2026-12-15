import { grantCovers, type Grant } from "./grants";
import { householdExposure, mergeIntervals, type Interval } from "./intervals";
import { MINUTES_PER_DAY } from "./time";

export type RejectionCode = "invalid_package" | "awaiting_access" | "cap_exceeded";

export interface PlanEntry {
  readonly grantRef: string;
  readonly unitCode: string;
  readonly start: number;
}

/** A technician-registered work package. The planner only evaluates; it never creates one. */
export interface PlanOption {
  readonly id: string;
  readonly affected: readonly string[];
  readonly windows: readonly Interval[];
  readonly verifiedReturnBetween: boolean;
  readonly entries: readonly PlanEntry[];
}

export interface PlanSnapshot {
  readonly service: string;
  readonly crew: string;
  readonly now: Date;
  readonly options: readonly PlanOption[];
  /** Active private limits by unit. Never leaves the server. */
  readonly caps: Readonly<Record<string, number>>;
  readonly grants: readonly Grant[];
}

export interface PlanChoice {
  readonly optionId: string;
  readonly feasible: boolean;
  readonly reasons: readonly RejectionCode[];
  readonly homes: number;
  readonly householdMinutes: number;
  readonly longest: number;
  readonly visits: number;
  readonly earliestStart: number;
}

export interface PlanResult {
  /** Feasible choices first in rank order, then rejected ones in rank order. */
  readonly choices: readonly PlanChoice[];
  readonly recommended: string | null;
  /** Aggregate rejection counts for the manager; no unit or limit is named. */
  readonly rejections: Partial<Record<RejectionCode, number>>;
}

function isValidPackage(option: PlanOption): boolean {
  if (option.affected.length === 0 || option.windows.length === 0) return false;
  return option.windows.every(
    ([start, end]) => Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= MINUTES_PER_DAY && end > start,
  );
}

function entriesCovered(option: PlanOption, snapshot: PlanSnapshot): boolean {
  return option.entries.every((entry) =>
    snapshot.grants.some(
      (grant) =>
        grant.ref === entry.grantRef &&
        grantCovers(grant, { unitCode: entry.unitCode, service: snapshot.service, crew: snapshot.crew, start: entry.start }, snapshot.now),
    ),
  );
}

function choose(option: PlanOption, snapshot: PlanSnapshot): PlanChoice {
  if (!isValidPackage(option)) {
    return { optionId: option.id, feasible: false, reasons: ["invalid_package"], homes: 0, householdMinutes: 0, longest: 0, visits: 0, earliestStart: MINUTES_PER_DAY };
  }
  const homes = [...new Set(option.affected)];
  const exposure = householdExposure(option.windows, option.verifiedReturnBetween);
  const reasons: RejectionCode[] = [];
  if (!entriesCovered(option, snapshot)) reasons.push("awaiting_access");
  if (homes.some((unit) => snapshot.caps[unit] !== undefined && exposure.longest > (snapshot.caps[unit] as number))) reasons.push("cap_exceeded");
  const merged = mergeIntervals(option.windows);
  return {
    optionId: option.id,
    feasible: reasons.length === 0,
    reasons,
    homes: homes.length,
    householdMinutes: exposure.total * homes.length,
    longest: exposure.longest,
    visits: merged.length,
    earliestStart: (merged[0] as [number, number])[0],
  };
}

/** Lexicographic rank: total household-minutes, longest outage, visits, earliest start, option id. */
function compare(left: PlanChoice, right: PlanChoice): number {
  return (
    left.householdMinutes - right.householdMinutes ||
    left.longest - right.longest ||
    left.visits - right.visits ||
    left.earliestStart - right.earliestStart ||
    (left.optionId < right.optionId ? -1 : left.optionId > right.optionId ? 1 : 0)
  );
}

/** Ranks authorized options. Only a feasible option can be recommended; none means operator review. */
export function evaluate(snapshot: PlanSnapshot): PlanResult {
  const all = snapshot.options.map((option) => choose(option, snapshot));
  const feasible = all.filter((choice) => choice.feasible).sort(compare);
  const rejected = all.filter((choice) => !choice.feasible).sort(compare);
  const rejections: Partial<Record<RejectionCode, number>> = {};
  for (const choice of rejected) for (const reason of choice.reasons) rejections[reason] = (rejections[reason] ?? 0) + 1;
  return { choices: [...feasible, ...rejected], recommended: feasible[0]?.optionId ?? null, rejections };
}
