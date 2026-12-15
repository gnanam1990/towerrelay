import { describe, expect, it, vi } from "vitest";
import viewInputFixture from "../docs/build-pack/08-reference/fixtures/view-input.json";
import { generateView, parseViewInput, replayProgram, SYSTEM_PREAMBLE, systemPrompt, validateProgram, type ViewContext } from "@/server/generate";

const comparison: ViewContext = { revision: 9, panel: "comparison", role: "manager", allowedIds: ["SPLIT", "ONE", "ALL"], actions: ["review"], feasibleIds: ["SPLIT"] };
const blocked: ViewContext = { revision: 9, panel: "blocked", role: "manager", allowedIds: ["blocked"], actions: ["requestOptions"], feasibleIds: [] };
const access: ViewContext = { revision: 4, panel: "access", role: "resident", allowedIds: ["g600", "g840"], actions: ["pickSlot"], feasibleIds: [] };
const recovery: ViewContext = { revision: 12, panel: "recovery", role: "resident", allowedIds: ["check"], actions: ["openCheck"], feasibleIds: [] };

const valid = `root = Panel("Compare authorized plans", [cmp])
cmp = PlanComparison(["SPLIT", "ONE", "ALL"], "SPLIT", @Review("SPLIT"))`;

describe("view input", () => {
  it("accepts the reference fixture", () => {
    expect(parseViewInput(viewInputFixture)).toMatchObject({ revision: 9, panel: "comparison" });
  });

  it.each([
    { ...viewInputFixture, extra: true },
    { ...viewInputFixture, allowedIds: ["5B's flat"] },
    { ...viewInputFixture, actions: ["approve"] },
    { ...viewInputFixture, revision: -1 },
  ])("rejects a malformed request %#", (input) => {
    expect(() => parseViewInput(input)).toThrow();
  });
});

describe("system prompt", () => {
  it("starts with the contract preamble and lists only library components", () => {
    const prompt = systemPrompt();
    expect(prompt.startsWith(SYSTEM_PREAMBLE)).toBe(true);
    expect(prompt).toContain("PlanComparison(");
    expect(prompt).toContain("NoOptions(");
  });
});

describe("program validation", () => {
  it("accepts a valid comparison", () => {
    expect(validateProgram(valid, comparison)).toEqual({ ok: true, errors: [] });
  });

  it.each([comparison, blocked, access, recovery])("accepts the replay program for $panel", (context) => {
    expect(validateProgram(replayProgram(context), context).ok).toBe(true);
  });

  const reject: [string, string][] = [
    ["empty output", ""],
    ["an unknown component", `root = Panel("x", [b])\nb = Bogus("SPLIT")`],
    ["an unknown reference", `root = Panel("x", [c])\nc = PlanComparison(["SPLIT", "7B"], "SPLIT", @Review("SPLIT"))`],
    ["a forged approval of a blocked option", `root = Panel("x", [c])\nc = PlanComparison(["SPLIT", "ONE"], "ONE", @Review("ONE"))`],
    ["review of a different option than recommended", `root = Panel("x", [c])\nc = PlanComparison(["SPLIT", "ONE"], "SPLIT", @Review("ONE"))`],
    ["an action not offered", `root = Panel("x", [c, n])\nc = PlanComparison(["SPLIT"], "SPLIT", @Review("SPLIT"))\nn = NoOptions("SPLIT", @RequestOptions("SPLIT"))`],
    ["a built-in URL action", `root = Panel("x", [c])\nc = PlanComparison(["SPLIT"], "SPLIT", @OpenUrl("https://example.com"))`],
    ["a URL in text", `root = Panel("See https://example.com", [c])\nc = PlanComparison(["SPLIT"], "SPLIT", @Review("SPLIT"))`],
    ["a truncated stream", `root = Panel("x", [c])\nc = PlanComparison(["SPLIT", "ONE"`],
    ["a component from another panel", `root = Panel("x", [s])\ns = SlotPicker(["SPLIT"])`],
    ["a dangling statement", `${valid}\nextra = NoOptions("SPLIT")`],
  ];

  it.each(reject)("rejects %s", (_label, program) => {
    const result = validateProgram(program, comparison);
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("rejects more than 40 nodes", () => {
    const ids = Array.from({ length: 41 }, (_, index) => `c${index}`);
    const program = [`root = Panel("x", [${ids.join(", ")}])`, ...ids.map((id) => `${id} = PlanComparison(["SPLIT"], "SPLIT")`)].join("\n");
    expect(validateProgram(program, comparison).errors.join(" ")).toMatch(/nodes/);
  });

  it("rejects an oversized program before parsing", () => {
    expect(validateProgram(`root = Panel("${"x".repeat(12001)}", [])`, comparison).errors.join(" ")).toMatch(/size/);
  });
});

describe("generation", () => {
  it("uses the replay program by default", async () => {
    const view = await generateView(comparison, { mode: "replay", currentRevision: async () => 9 });
    expect(view).toMatchObject({ revision: 9, panel: "comparison", mode: "replay" });
    expect(validateProgram(view.program, comparison).ok).toBe(true);
  });

  it("uses a valid live program and labels it live", async () => {
    const live = vi.fn().mockResolvedValue(valid);
    const view = await generateView(comparison, { mode: "live", live, currentRevision: async () => 9 });
    expect(view).toMatchObject({ mode: "live", program: valid });
    expect(live).toHaveBeenCalledOnce();
    const [system, user] = live.mock.calls[0] as [string, string];
    expect(system.startsWith(SYSTEM_PREAMBLE)).toBe(true);
    expect(JSON.parse(user)).toEqual({ revision: 9, panel: "comparison", role: "manager", allowedIds: ["SPLIT", "ONE", "ALL"], actions: ["review"] });
  });

  it("falls back to the replay program when live output is invalid", async () => {
    const live = vi.fn().mockResolvedValue(`root = Panel("x", [c])\nc = PlanComparison(["ONE"], "ONE", @Review("ONE"))`);
    const view = await generateView(comparison, { mode: "live", live, currentRevision: async () => 9 });
    expect(view).toMatchObject({ mode: "replay", fallback: "invalid_output" });
  });

  it("falls back when the provider fails and never retries", async () => {
    const live = vi.fn().mockRejectedValue(new Error("timeout"));
    const view = await generateView(comparison, { mode: "live", live, currentRevision: async () => 9 });
    expect(view).toMatchObject({ mode: "replay", fallback: "provider_unavailable" });
    expect(live).toHaveBeenCalledOnce();
  });

  it("discards a result whose revision changed while generating", async () => {
    await expect(generateView(comparison, { mode: "replay", currentRevision: async () => 10 })).rejects.toMatchObject({ status: 409 });
  });
});
