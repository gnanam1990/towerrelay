// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decisionLibrary, HostDataContext, type HostData } from "@/ui/library";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const host: HostData = {
  options: {
    ONE: { id: "ONE", label: "One visit", homes: 12, windows: "10:00–11:15", longest: 75, householdMinutes: 900, visits: 1, fits: false, reason: "limit" },
    SPLIT: { id: "SPLIT", label: "Two visits", homes: 12, windows: "10:00–10:45, 14:00–14:45", longest: 45, householdMinutes: 1080, visits: 2, fits: true, reason: "" },
  },
  slots: {},
  checks: {},
  blocked: {},
};

const program = `root = Panel("Compare authorized plans", [cmp])
cmp = PlanComparison(["SPLIT", "ONE"], "SPLIT", @Review("SPLIT"))`;

afterEach(cleanup);

describe("OpenUI renderer smoke", () => {
  it("renders a tiny comparison and emits exactly one action per click", async () => {
    const onAction = vi.fn();
    await act(async () => {
      render(
        <HostDataContext.Provider value={host}>
          <Renderer response={program} library={decisionLibrary} onAction={onAction} />
        </HostDataContext.Provider>,
      );
    });
    expect(screen.getByText("Two visits")).toBeTruthy();
    expect(screen.getByText("One visit")).toBeTruthy();
    expect(onAction).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Review two visits/i }));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0]?.[0]).toMatchObject({ type: "Review", params: { optionId: "SPLIT" } });
  });
});
