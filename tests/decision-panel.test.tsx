// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DecisionPanel } from "@/ui/DecisionPanel";
import type { HostData } from "@/ui/library";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

const host: HostData = {
  options: {
    ONE: { id: "ONE", label: "One visit", homes: 12, windows: "10:00–11:15", longest: 75, householdMinutes: 900, visits: 1, fits: false, reason: "Exceeds a private household limit" },
    SPLIT: { id: "SPLIT", label: "Two visits", homes: 12, windows: "10:00–10:45, 14:00–14:45", longest: 45, householdMinutes: 1080, visits: 2, fits: true, reason: "" },
  },
  slots: {},
  checks: {},
  blocked: {},
};

const program = `root = Panel("Compare authorized plans", [cmp])
cmp = PlanComparison(["SPLIT", "ONE"], "SPLIT", @Review("SPLIT"))`;

describe("decision panel", () => {
  it("renders host figures and delivers one review action", async () => {
    const onAction = vi.fn();
    render(<DecisionPanel view={{ revision: 9, panel: "comparison", program, mode: "replay" }} host={host} onAction={onAction} />);
    expect(screen.getByText("Replay layout · live data")).toBeTruthy();
    expect(screen.getByText(/1,080 home-minutes/)).toBeTruthy();
    expect(screen.getByText(/180 more/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Review two visits" })));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith({ name: "Review", id: "SPLIT" });
  });

  it("delivers the exact visit a household picks, not only the first one", async () => {
    const onAction = vi.fn();
    const slots: HostData = {
      ...host,
      slots: {
        g600: { id: "g600", window: "10:00–10:15", status: "granted" },
        g840: { id: "g840", window: "14:00–14:15", status: "granted" },
      },
    };
    const access = `root = Panel("Visits that need your answer", [pick])
pick = SlotPicker(["g600", "g840"], @PickSlot("g600"))`;
    render(<DecisionPanel view={{ revision: 4, panel: "access", program: access, mode: "replay" }} host={slots} onAction={onAction} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Change for 14:00–14:15/ })));
    expect(onAction).toHaveBeenCalledWith({ name: "PickSlot", id: "g840" });
  });

  it("labels a live program", () => {
    render(<DecisionPanel view={{ revision: 9, panel: "comparison", program, mode: "live" }} host={host} onAction={vi.fn()} />);
    expect(screen.getByText("Generated live · live data")).toBeTruthy();
  });

  it("shows a skeleton while loading", () => {
    render(<DecisionPanel view={null} host={host} onAction={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toMatch(/Preparing/);
  });
});
