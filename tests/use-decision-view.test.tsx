// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/client/api";
import { useDecisionView } from "@/client/useDecisionView";

const apiWrite = vi.hoisted(() => vi.fn());
vi.mock("@/client/api", async (original) => ({ ...(await original<typeof import("@/client/api")>()), apiWrite }));

const view = (revision: number) => ({ view: { revision, panel: "comparison", program: "p", mode: "replay" }, fallback: null });

afterEach(() => apiWrite.mockReset());

describe("useDecisionView", () => {
  it("asks the screen to fetch the current case when the server is ahead", async () => {
    apiWrite.mockRejectedValue(new ApiError(409, { code: "stale_revision", message: "stale" } as never));
    const onConflict = vi.fn();
    const { result } = renderHook(() => useDecisionView("manager", "inc-1", 3, { onConflict }));
    await waitFor(() => expect(onConflict).toHaveBeenCalledOnce());
    expect(result.current.kind).toBe("loading");
  });

  it("keeps the last panel, marked stale, while the next revision loads", async () => {
    apiWrite.mockResolvedValueOnce(view(3));
    const { result, rerender } = renderHook(({ revision }) => useDecisionView("manager", "inc-1", revision), { initialProps: { revision: 3 } });
    await waitFor(() => expect(result.current).toMatchObject({ kind: "ready", stale: false }));
    apiWrite.mockReturnValueOnce(new Promise(() => undefined));
    rerender({ revision: 4 });
    expect(result.current).toMatchObject({ kind: "ready", stale: true, view: { revision: 3 } });
  });

  it("reports an error that is not a conflict", async () => {
    apiWrite.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useDecisionView("crew", "inc-1", 3));
    await waitFor(() => expect(result.current.kind).toBe("error"));
  });
});
