// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { BuildingUnitView } from "@/server/projection";
import { Impact } from "@/ui/Impact";
import { unitStatus } from "@/ui/units";

const AFFECTED = new Set(["1B", "2B", "3B", "4B", "5B", "6B", "7B", "8B", "9B", "10B", "11B", "12B"]);

function harborUnits(): BuildingUnitView[] {
  return Array.from({ length: 12 }, (_, index) => index + 1).flatMap((floor) =>
    ["A", "B", "C", "D"].map((position) => {
      const code = `${floor}${position}`;
      return { code, floor, position, affected: AFFECTED.has(code), access: code === "7B" ? ("withdrawn" as const) : null, recovery: null };
    }),
  );
}

describe("building impact", () => {
  afterEach(cleanup);

  it("labels 12 affected and 36 unaffected homes in the cutaway", () => {
    render(<Impact units={harborUnits()} floors={12} focusLabel="Two visits" />);
    const cutaway = screen.getByRole("group", { name: /building cutaway/i });
    const cells = within(cutaway).getAllByRole("button");
    expect(cells).toHaveLength(48);
    expect(cells.filter((cell) => /not affected/i.test(cell.getAttribute("aria-label") ?? ""))).toHaveLength(36);
    expect(cells.filter((cell) => /planned/i.test(cell.getAttribute("aria-label") ?? ""))).toHaveLength(12);
    expect(screen.getByTestId("impact-count").textContent).toBe("12 affected of 48 · Two visits");
  });

  it("offers the same homes and selection in the floor list, without the SVG", async () => {
    const user = userEvent.setup();
    render(<Impact units={harborUnits()} floors={12} focusLabel="Two visits" />);
    await user.click(screen.getByRole("button", { name: "Floor list" }));
    expect(screen.queryByRole("group", { name: /building cutaway/i })).toBeNull();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("button")).toHaveLength(48);
    await user.click(within(table).getByRole("button", { name: /7B/ }));
    expect(screen.getByText(/floor 7 · Planned · entry withdrawn/)).toBeTruthy();
  });

  it("selects a home from the keyboard in the cutaway", async () => {
    const user = userEvent.setup();
    render(<Impact units={harborUnits()} floors={12} focusLabel="Two visits" />);
    const cell = screen.getByRole("button", { name: /^9B:/ });
    cell.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: /^9B:/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/floor 9 · Planned interruption/)).toBeTruthy();
  });

  it("never signals status by color alone", () => {
    for (const unit of harborUnits().filter((candidate) => candidate.affected)) {
      const status = unitStatus(unit);
      expect(status.symbol).not.toBe("");
      expect(status.label.length).toBeGreaterThan(0);
    }
  });
});
