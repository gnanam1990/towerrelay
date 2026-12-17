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

  it("renders a generated note and the host's reasons for blocked options", () => {
    const rich = `root = Panel("Two shorter visits fit", [note, cmp, why])
note = Note("Splitting the work keeps each home inside its limit.", "ok")
cmp = PlanComparison(["SPLIT", "ONE"], "SPLIT", @Review("SPLIT"))
why = WhyBlocked(["ONE"])`;
    render(<DecisionPanel view={{ revision: 9, panel: "comparison", program: rich, mode: "live" }} host={host} onAction={vi.fn()} />);
    expect(screen.getByText("Splitting the work keeps each home inside its limit.")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Why other plans are blocked" }).textContent).toMatch(/One visit.*Exceeds a private household limit/);
  });

  it("shows the OpenUI Lang program behind the panel", () => {
    render(<DecisionPanel view={{ revision: 9, panel: "comparison", program, mode: "live" }} host={host} onAction={vi.fn()} />);
    expect(screen.getByText("View OpenUI Lang")).toBeTruthy();
    expect(screen.getByTestId("openui-source").textContent).toBe(program);
  });

  it("keeps the previous panel visible and focusable but ignores actions while a new revision loads", async () => {
    const onAction = vi.fn();
    render(<DecisionPanel view={{ revision: 9, panel: "comparison", program, mode: "live" }} host={host} onAction={onAction} updating />);
    expect(screen.getByText(/Updating/)).toBeTruthy();
    const body = screen.getByTestId("decision-body");
    expect(body.getAttribute("aria-busy")).toBe("true");
    // inert would drop keyboard focus on every update; actions are ignored instead.
    expect(body.hasAttribute("inert")).toBe(false);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Review two visits" })));
    expect(onAction).not.toHaveBeenCalled();
  });

  describe("crew work steps", () => {
    const work: HostData = {
      ...host,
      visits: {
        "visit-0": { id: "visit-0", ordinal: 0, window: "10:00–10:45", state: "restored" },
        "visit-1": { id: "visit-1", ordinal: 1, window: "16:00–16:45", state: "started" },
      },
      workPaused: false,
    };
    const steps = `root = Panel("Today's visits", [steps])
steps = WorkSteps(["visit-0", "visit-1"], @Work("visit-1"))`;

    it("orders visits by the host, whatever order the program lists them in", () => {
      const pending: HostData = { ...work, visits: { ...work.visits, "visit-0": { ...work.visits!["visit-0"]!, state: "pending" }, "visit-1": { ...work.visits!["visit-1"]!, state: "pending" } } };
      const reversed = `root = Panel("Today's visits", [steps])\nsteps = WorkSteps(["visit-1", "visit-0", "visit-0"], @Work("visit-1"))`;
      render(<DecisionPanel view={{ revision: 14, panel: "work", program: reversed, mode: "live" }} host={pending} onAction={vi.fn()} />);
      expect(screen.getByRole("button", { name: "Start visit 1" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Start visit 2" })).toBeNull();
      expect(screen.getAllByText(/^Visit 1$/)).toHaveLength(1);
    });

    it("offers only the next permitted step and delivers it with its visit", async () => {
      const onAction = vi.fn();
      render(<DecisionPanel view={{ revision: 14, panel: "work", program: steps, mode: "live" }} host={work} onAction={onAction} />);
      expect(screen.queryByRole("button", { name: /Start visit/ })).toBeNull();
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Service returned" })));
      expect(onAction).toHaveBeenCalledWith({ name: "Work", id: "visit-1", work: "restored" });
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "No return · pause" })));
      expect(onAction).toHaveBeenLastCalledWith({ name: "Work", id: "visit-1", work: "pause" });
    });

    it("offers completion only once every visit has service back", async () => {
      const onAction = vi.fn();
      const done: HostData = { ...work, visits: { ...work.visits, "visit-1": { id: "visit-1", ordinal: 1, window: "16:00–16:45", state: "restored" } } };
      render(<DecisionPanel view={{ revision: 15, panel: "work", program: steps, mode: "live" }} host={done} onAction={onAction} />);
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Mark the job complete" })));
      expect(onAction).toHaveBeenCalledWith({ name: "Work", id: "visit-1", work: "complete" });
    });

    it("shows steps without buttons when the program offers no work action", () => {
      const readOnly = `root = Panel("Today's visits", [steps])\nsteps = WorkSteps(["visit-0", "visit-1"])`;
      render(<DecisionPanel view={{ revision: 14, panel: "work", program: readOnly, mode: "live" }} host={work} onAction={vi.fn()} />);
      expect(screen.getByText("Visit 2")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Service returned" })).toBeNull();
    });
  });
});
