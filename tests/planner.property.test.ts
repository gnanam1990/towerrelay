import { describe, expect, it } from "vitest";
import { householdExposure } from "@/domain/intervals";
import { evaluate, type PlanOption } from "@/domain/rank";

/** Small deterministic generator so failures replay exactly. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function randomWindows(next: () => number): [number, number][] {
  const count = 1 + Math.floor(next() * 4);
  const windows: [number, number][] = [];
  let cursor = Math.floor(next() * 300);
  for (let index = 0; index < count; index += 1) {
    const start = cursor + Math.floor(next() * 120);
    const end = start + 1 + Math.floor(next() * 120);
    windows.push([start, Math.min(end, 1440)]);
    cursor = end;
    if (cursor >= 1400) break;
  }
  return windows.filter(([start, end]) => end > start);
}

function shuffle<T>(items: readonly T[], next: () => number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(next() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap] as T, copy[index] as T];
  }
  return copy;
}

describe("planner properties", () => {
  it("longest outage never exceeds total and never shrinks when the gap is unverified", () => {
    const next = rng(7);
    for (let run = 0; run < 500; run += 1) {
      const windows = randomWindows(next);
      const verified = householdExposure(windows, true);
      const unverified = householdExposure(windows, false);
      expect(verified.longest).toBeLessThanOrEqual(verified.total);
      expect(unverified.longest).toBeGreaterThanOrEqual(verified.longest);
    }
  });

  it("is unchanged by shuffled or duplicated intervals and shuffled options", () => {
    const next = rng(42);
    for (let run = 0; run < 200; run += 1) {
      const options: PlanOption[] = Array.from({ length: 4 }, (_, index) => ({
        id: `O${index}`,
        affected: ["1B", "2B", "5B"].slice(0, 1 + (index % 3)),
        windows: randomWindows(next),
        verifiedReturnBetween: next() > 0.5,
        entries: [],
      }));
      const cap = next() > 0.3 ? 30 + Math.floor(next() * 120) : null;
      const caps: Record<string, number> = cap === null ? {} : { "5B": cap };
      const base = { service: "water", crew: "demo-team", now: new Date(0), caps, grants: [] };
      const expected = evaluate({ ...base, options });
      const noisy = shuffle(options, next).map((option) => ({ ...option, windows: shuffle([...option.windows, ...option.windows], next) }));
      const actual = evaluate({ ...base, options: noisy });
      expect(actual.recommended).toBe(expected.recommended);
      expect(actual.choices.map((choice) => choice.optionId)).toEqual(expected.choices.map((choice) => choice.optionId));
    }
  });

  it("never recommends an option whose longest outage exceeds a cap", () => {
    const next = rng(99);
    for (let run = 0; run < 300; run += 1) {
      const cap = 1 + Math.floor(next() * 200);
      const options: PlanOption[] = Array.from({ length: 3 }, (_, index) => ({ id: `P${index}`, affected: ["5B"], windows: randomWindows(next), verifiedReturnBetween: next() > 0.5, entries: [] }));
      const result = evaluate({ service: "water", crew: "demo-team", now: new Date(0), caps: { "5B": cap }, grants: [], options });
      const chosen = result.choices.find((choice) => choice.optionId === result.recommended);
      if (chosen) expect(chosen.longest).toBeLessThanOrEqual(cap);
    }
  });
});
