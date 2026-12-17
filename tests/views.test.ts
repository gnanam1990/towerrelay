import { describe, expect, it } from "vitest";
import { parseViewInput } from "@/server/generate";
import type { CaseProjection, ChoiceView } from "@/server/projection";
import { buildViewContext } from "@/server/views";

const incident = { id: "inc-1", title: "Valve", service: "water", phase: "Review", revision: 9, localDate: "2026-12-18", zone: "Asia/Kolkata", mapVersion: 1, buildingName: "Harbor House" } as const;

const choice = (optionId: string, feasible: boolean, reason: string): ChoiceView => ({
  optionId,
  label: optionId === "SPLIT" ? "Two visits" : "One visit",
  windows: "10:00–10:45",
  homes: 12,
  householdMinutes: 900,
  longest: feasible ? 45 : 75,
  visits: feasible ? 2 : 1,
  feasible,
  reason,
});

const manager: CaseProjection = {
  role: "manager",
  incident,
  plan: { recommended: "SPLIT", rejections: { cap_exceeded: 1 }, choices: [choice("SPLIT", true, ""), choice("ONE", false, "Exceeds a private household limit")] },
  approval: null,
};

describe("view facts", () => {
  it("gives the manager the option facts behind every reference", () => {
    const context = buildViewContext(manager);
    expect(context?.panel).toBe("comparison");
    expect(context?.facts).toEqual({
      phase: "Review",
      options: [
        { id: "SPLIT", label: "Two visits", visits: 2, longestMinutes: 45, homes: 12, fits: true, reason: "" },
        { id: "ONE", label: "One visit", visits: 1, longestMinutes: 75, homes: 12, fits: false, reason: "Exceeds a private household limit" },
      ],
    });
    if (!context) throw new Error("expected a view context");
    const input = { revision: context.revision, panel: context.panel, role: context.role, allowedIds: context.allowedIds, actions: context.actions, facts: context.facts };
    expect(() => parseViewInput(input)).not.toThrow();
  });

  it("passes the crew only the masked reason the projection already gives it", () => {
    const crew: CaseProjection = { ...manager, role: "crew", plan: { ...manager.plan, rejections: {}, choices: [choice("SPLIT", true, ""), choice("ONE", false, "Not usable yet")] } };
    const context = buildViewContext(crew);
    expect(JSON.stringify(context?.facts)).not.toMatch(/limit/i);
    expect(context?.actions).toEqual([]);
  });

  it("gives a household only its own visits and never its limit", () => {
    const home: CaseProjection = {
      role: "resident",
      incident,
      plan: { recommended: null, rejections: {}, choices: [] },
      approval: null,
      home: {
        unitCode: "5B",
        affected: true,
        limitMinutes: 60,
        windows: [],
        grants: [{ ref: "g600", window: "10:00–10:15", status: "requested" }] as never,
        notices: [],
        recovery: { status: null, canAnswer: false },
      },
    };
    const context = buildViewContext(home);
    expect(context?.facts).toEqual({ phase: "Review", slots: [{ id: "g600", window: "10:00–10:15", status: "requested" }] });
    expect(JSON.stringify(context)).not.toMatch(/"60"|:60|5B|limit/i);
  });

  it("gives the crew a work panel once a plan is approved", () => {
    const crew: CaseProjection = {
      ...manager,
      role: "crew",
      incident: { ...incident, phase: "Working", revision: 14 },
      approval: { optionId: "SPLIT", revision: 10, approvedAt: "2026-12-18T04:00:00.000Z", affectedCount: 12 },
      work: {
        windows: [
          { ordinal: 0, window: "10:00–10:45", state: "restored" },
          { ordinal: 1, window: "16:00–16:45", state: "pending" },
        ],
      },
    };
    const context = buildViewContext(crew);
    expect(context).toMatchObject({ panel: "work", role: "crew", allowedIds: ["visit-0", "visit-1"], actions: ["work"] });
    expect(context?.facts).toEqual({
      phase: "Working",
      visits: [
        { id: "visit-0", window: "10:00–10:45", state: "restored" },
        { id: "visit-1", window: "16:00–16:45", state: "pending" },
      ],
    });
  });

  it("gives the manager no work panel", () => {
    const working: CaseProjection = { ...manager, incident: { ...incident, phase: "Working" }, work: { windows: [{ ordinal: 0, window: "10:00–10:45", state: "started" }] } };
    expect(buildViewContext(working)).toBeNull();
  });
});
