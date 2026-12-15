import { describe, expect, it } from "vitest";
import cases from "../docs/build-pack/08-reference/fixtures/cases.json";
import harbor from "../docs/build-pack/08-reference/fixtures/harbor.json";
import { ENTRY_MINUTES, type Grant } from "@/domain/grants";
import { householdExposure, mergeIntervals } from "@/domain/intervals";
import { evaluate, type PlanOption, type PlanSnapshot } from "@/domain/rank";

const NOW = new Date("2026-12-18T00:00:00Z");

function grant(ref: string, status: Grant["status"] = "granted"): Grant {
  const start = Number(ref.slice(1));
  return { ref, unitCode: harbor.grantOwner, service: harbor.service, crew: harbor.crew, start, end: start + ENTRY_MINUTES, status, expiresAt: null };
}

function harborOption(id: string): PlanOption {
  const option = harbor.options.find((candidate) => candidate.id === id);
  if (!option) throw new Error(id);
  return {
    id: option.id,
    affected: (harbor.groups as Record<string, string[]>)[option.group] ?? [],
    windows: option.windows.map(([start, end]) => [start, end] as [number, number]),
    verifiedReturnBetween: option.verifiedReturnBetween,
    entries: option.requiredGrants.map((ref) => ({ grantRef: ref, unitCode: harbor.grantOwner, start: Number(ref.slice(1)) })),
  };
}

function snapshot(input: { cap: number | null; includeLate: boolean; grants: string[] }): PlanSnapshot {
  const ids = input.includeLate ? ["ALL", "ONE", "SPLIT", "LATE"] : ["ALL", "ONE", "SPLIT"];
  return {
    service: harbor.service,
    crew: harbor.crew,
    now: NOW,
    options: ids.map(harborOption),
    caps: input.cap === null ? {} : { [harbor.limitOwner]: input.cap },
    grants: input.grants.map((ref) => grant(ref)),
  };
}

describe("interval arithmetic", () => {
  it("merges overlapping and adjacent intervals", () => {
    expect(mergeIntervals([[600, 645], [645, 700], [500, 520], [510, 530]])).toEqual([[500, 530], [600, 700]]);
  });

  it("treats adjacent windows as one continuous outage", () => {
    expect(householdExposure([[600, 630], [630, 660]], true)).toEqual({ total: 60, longest: 60 });
  });

  it("treats an unverified gap as continuous outage", () => {
    expect(householdExposure([[600, 645], [840, 885]], false)).toEqual({ total: 285, longest: 285 });
    expect(householdExposure([[600, 645], [840, 885]], true)).toEqual({ total: 90, longest: 45 });
  });
});

describe("reference cases", () => {
  it.each(cases)("$caseId cap $cap late $includeLate grants $grants → $expected", (row) => {
    const result = evaluate(snapshot(row));
    expect(result.recommended).toBe(row.expected);
  });

  it("reports the Harbor figures", () => {
    const result = evaluate(snapshot({ cap: 60, includeLate: false, grants: ["g540", "g600", "g840"] }));
    const byId = Object.fromEntries(result.choices.map((choice) => [choice.optionId, choice]));
    expect(byId.ALL).toMatchObject({ homes: 48, householdMinutes: 4320, longest: 90, feasible: false, reasons: ["cap_exceeded"] });
    expect(byId.ONE).toMatchObject({ homes: 12, householdMinutes: 900, longest: 75, feasible: false, reasons: ["cap_exceeded"] });
    expect(byId.SPLIT).toMatchObject({ homes: 12, householdMinutes: 1080, longest: 45, visits: 2, feasible: true, reasons: [] });
    expect(result.rejections).toEqual({ cap_exceeded: 2 });
  });

  it("passes a cap equal to the longest outage", () => {
    expect(evaluate(snapshot({ cap: 45, includeLate: false, grants: ["g540", "g600", "g840"] })).recommended).toBe("SPLIT");
  });

  it("marks a missing grant as awaiting access, never approvable", () => {
    const result = evaluate(snapshot({ cap: 60, includeLate: false, grants: ["g540", "g600"] }));
    const split = result.choices.find((choice) => choice.optionId === "SPLIT");
    expect(split).toMatchObject({ feasible: false, reasons: ["awaiting_access"] });
    expect(result.recommended).toBeNull();
  });

  it("does not accept a requested, withdrawn or foreign grant", () => {
    const base = snapshot({ cap: 60, includeLate: false, grants: ["g540", "g600"] });
    for (const extra of [grant("g840", "requested"), grant("g840", "withdrawn"), { ...grant("g840"), crew: "night-team" }]) {
      expect(evaluate({ ...base, grants: [...base.grants, extra] }).recommended).toBeNull();
    }
  });

  it("cannot treat an unverified split as a real split", () => {
    const base = snapshot({ cap: 60, includeLate: false, grants: ["g540", "g600", "g840"] });
    const options = base.options.map((option) => (option.id === "SPLIT" ? { ...option, verifiedReturnBetween: false } : option));
    expect(evaluate({ ...base, options }).recommended).toBeNull();
  });

  it("rejects a malformed package before ranking", () => {
    const base = snapshot({ cap: null, includeLate: false, grants: ["g540", "g600", "g840"] });
    const broken: PlanOption[] = [
      { ...harborOption("ONE"), id: "EMPTY", affected: [] },
      { ...harborOption("ONE"), id: "BACKWARDS", windows: [[700, 600]] },
      { ...harborOption("ONE"), id: "FRACTION", windows: [[600, 600.5]] },
    ];
    const result = evaluate({ ...base, options: [...base.options, ...broken] });
    for (const id of ["EMPTY", "BACKWARDS", "FRACTION"]) {
      expect(result.choices.find((choice) => choice.optionId === id)).toMatchObject({ feasible: false, reasons: ["invalid_package"] });
    }
    expect(result.recommended).toBe("ONE");
  });

  it("returns no recommendation for an empty option set", () => {
    const result = evaluate({ ...snapshot({ cap: null, includeLate: false, grants: [] }), options: [] });
    expect(result).toMatchObject({ recommended: null, choices: [] });
  });

  it("breaks exact ties by the stable option id", () => {
    const base = snapshot({ cap: null, includeLate: false, grants: ["g540", "g600", "g840"] });
    const twin = { ...harborOption("ONE"), id: "AAA" };
    expect(evaluate({ ...base, options: [...base.options, twin] }).recommended).toBe("AAA");
  });
});
