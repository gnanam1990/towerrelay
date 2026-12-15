// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrivateLimit } from "@/ui/PrivateLimit";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(cleanup);

async function enter(value: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Longest time without water you can manage (minutes)"), { target: { value } });
  });
}

describe("private limit control", () => {
  it("shows that no maximum is set until the resident confirms one", async () => {
    render(<PrivateLimit current={null} onConfirm={vi.fn()} />);
    expect(screen.getByText("No maximum set")).toBeTruthy();
  });

  it("previews before saving and never auto-submits", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<PrivateLimit current={null} onConfirm={onConfirm} />);
    await enter("60");
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Preview" })));
    expect(screen.getByText(/at most 60 minutes/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirm 60 minutes" })));
    expect(onConfirm).toHaveBeenCalledWith(60);
    expect(screen.getByRole("status").textContent).toMatch(/Saved privately/);
  });

  it("shows an inline message for an invalid value", async () => {
    const onConfirm = vi.fn();
    render(<PrivateLimit current={null} onConfirm={onConfirm} />);
    await enter("1.5");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Preview" })));
    expect(screen.getByText("Enter whole minutes from 1 to 1440.")).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("clears an existing maximum explicitly", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<PrivateLimit current={60} onConfirm={onConfirm} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove my maximum" })));
    expect(onConfirm).toHaveBeenCalledWith(null);
  });

  it("keeps the draft when saving fails", async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error("offline"));
    render(<PrivateLimit current={null} onConfirm={onConfirm} />);
    await enter("45");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Preview" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirm 45 minutes" })));
    expect(screen.getByRole("alert").textContent).toMatch(/Not saved/);
    expect(screen.getByRole("button", { name: "Confirm 45 minutes" })).toBeTruthy();
  });
});
