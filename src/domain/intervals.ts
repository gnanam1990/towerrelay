/** Minutes from local midnight, end exclusive. */
export type Interval = readonly [number, number];

export interface Exposure {
  /** Total interrupted minutes for one household, T(h). */
  readonly total: number;
  /** Longest uninterrupted outage for one household, C(h). */
  readonly longest: number;
}

/** Sorts and unions intervals. Overlapping and touching intervals become one. */
export function mergeIntervals(intervals: readonly Interval[]): [number, number][] {
  const sorted = [...intervals].sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  const merged: [number, number][] = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      merged[merged.length - 1] = [last[0], Math.max(last[1], end)];
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

/**
 * Outage seen by one household. Without a technician-verified return between windows the
 * gap counts as outage, so splitting one outage on paper cannot evade a limit.
 */
export function householdExposure(windows: readonly Interval[], verifiedReturnBetween: boolean): Exposure {
  const merged = mergeIntervals(windows);
  if (merged.length === 0) return { total: 0, longest: 0 };
  if (!verifiedReturnBetween) {
    const span = (merged[merged.length - 1] as [number, number])[1] - (merged[0] as [number, number])[0];
    return { total: span, longest: span };
  }
  let total = 0;
  let longest = 0;
  for (const [start, end] of merged) {
    total += end - start;
    longest = Math.max(longest, end - start);
  }
  return { total, longest };
}
