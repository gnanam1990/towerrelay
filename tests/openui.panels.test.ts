import { describe, expect, it, vi } from "vitest";
import { extractProgram, generateView, replayProgram, systemPrompt, validateProgram, ViewCache, type GeneratedView, type ViewContext } from "@/server/generate";

const options = [
  { id: "SPLIT", label: "Two visits", visits: 2, longestMinutes: 45, homes: 12, fits: true, reason: "" },
  { id: "ONE", label: "One visit", visits: 1, longestMinutes: 75, homes: 12, fits: false, reason: "Exceeds a private household limit" },
  { id: "ALL", label: "Whole building", visits: 1, longestMinutes: 90, homes: 48, fits: false, reason: "Exceeds a private household limit" },
];

const comparison: ViewContext = {
  revision: 9,
  panel: "comparison",
  role: "manager",
  allowedIds: ["SPLIT", "ONE", "ALL"],
  actions: ["review"],
  feasibleIds: ["SPLIT"],
  facts: { phase: "Review", options },
};

const work: ViewContext = {
  revision: 14,
  panel: "work",
  role: "crew",
  allowedIds: ["visit-0", "visit-1"],
  actions: ["work"],
  feasibleIds: [],
  facts: {
    phase: "Working",
    visits: [
      { id: "visit-0", window: "10:00–10:45", state: "restored" },
      { id: "visit-1", window: "16:00–16:45", state: "pending" },
    ],
  },
};

const blocked: ViewContext = { revision: 9, panel: "blocked", role: "manager", allowedIds: ["blocked"], actions: ["requestOptions"], feasibleIds: [], facts: { phase: "Blocked", options: options.slice(1) } };
const access: ViewContext = {
  revision: 4,
  panel: "access",
  role: "resident",
  allowedIds: ["g600", "g840"],
  actions: ["pickSlot"],
  feasibleIds: [],
  facts: { phase: "Review", slots: [{ id: "g600", window: "10:00–10:15", status: "requested" }, { id: "g840", window: "14:00–14:15", status: "granted" }] },
};
const recovery: ViewContext = { revision: 12, panel: "recovery", role: "resident", allowedIds: ["check"], actions: ["openCheck"], feasibleIds: [], facts: { phase: "Verifying", answered: false } };

const cmp = `cmp = PlanComparison(["SPLIT", "ONE", "ALL"], "SPLIT", @Review("SPLIT"))`;

describe("richer decision panels", () => {
  it("accepts a note, the comparison and the blocked reasons in one panel", () => {
    const program = `root = Panel("Two shorter visits fit every home", [note, cmp, why])
note = Note("Splitting the work keeps each home inside its private limit.", "ok")
${cmp}
why = WhyBlocked(["ONE", "ALL"])`;
    expect(validateProgram(program, comparison)).toEqual({ ok: true, errors: [] });
  });

  it.each([
    ["a note with a figure", `note = Note("Home 5B can only go 60 minutes.", "info")`, /digits/],
    ["a note over 160 characters", `note = Note("${"a".repeat(161)}", "info")`, /long/],
    ["a note with a link", `note = Note("Read www.example.com first", "info")`, /URL/],
    ["a note with an unknown tone", `note = Note("Review the plan", "panic")`, /tone|type-mismatch/],
    ["a note with an Arabic-Indic time", `note = Note("Start at ١٠:٠٠", "info")`, /digits/],
  ])("rejects %s", (_label, line, error) => {
    const program = `root = Panel("Plans", [note, cmp])\n${line}\n${cmp}`;
    const result = validateProgram(program, comparison);
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toMatch(error);
  });

  it("rejects blocked reasons for an option that fits", () => {
    const program = `root = Panel("Plans", [cmp, why])\n${cmp}\nwhy = WhyBlocked(["SPLIT"])`;
    expect(validateProgram(program, comparison).errors.join(" ")).toMatch(/fits/);
  });

  it("rejects a panel without its primary decision", () => {
    const program = `root = Panel("Plans", [note])\nnote = Note("Nothing to decide", "info")`;
    expect(validateProgram(program, comparison).errors.join(" ")).toMatch(/primary/);
  });

  it("rejects the primary decision twice", () => {
    const program = `root = Panel("Plans", [cmp, cmp2])\n${cmp}\ncmp2 = PlanComparison(["SPLIT"], "SPLIT")`;
    expect(validateProgram(program, comparison).errors.join(" ")).toMatch(/primary/);
  });

  it("rejects more than four blocks", () => {
    const notes = ["a", "b", "c", "d"].map((id) => `${id} = Note("Read this", "info")`);
    const program = [`root = Panel("Plans", [cmp, a, b, c, d])`, cmp, ...notes].join("\n");
    expect(validateProgram(program, comparison).errors.join(" ")).toMatch(/blocks/);
  });

  it("keeps blocked reasons out of a household panel", () => {
    const program = `root = Panel("Visits", [pick, why])\npick = SlotPicker(["g600"], @PickSlot("g600"))\nwhy = WhyBlocked(["g600"])`;
    expect(validateProgram(program, access).ok).toBe(false);
  });

  it("accepts the crew work steps with the offered work action", () => {
    const program = `root = Panel("Today's visits", [steps])\nsteps = WorkSteps(["visit-0", "visit-1"], @Work("visit-1"))`;
    expect(validateProgram(program, work)).toEqual({ ok: true, errors: [] });
  });

  it("rejects work steps for an unknown visit", () => {
    const program = `root = Panel("Today's visits", [steps])\nsteps = WorkSteps(["visit-0", "visit-9"])`;
    expect(validateProgram(program, work).ok).toBe(false);
  });

  it.each([
    ["visits out of host order", `steps = WorkSteps(["visit-1", "visit-0"], @Work("visit-1"))`, /every visit in order/],
    ["a missing visit", `steps = WorkSteps(["visit-1"], @Work("visit-1"))`, /every visit in order/],
    ["a repeated visit", `steps = WorkSteps(["visit-0", "visit-1", "visit-1"], @Work("visit-1"))`, /every visit in order/],
    ["no work action although work is offered", `steps = WorkSteps(["visit-0", "visit-1"])`, /needs its Work action/],
  ])("rejects work steps with %s", (_label, line, error) => {
    const result = validateProgram(`root = Panel("Today's visits", [steps])\n${line}`, work);
    expect(result.ok).toBe(false);
    expect(result.errors.join(" ")).toMatch(error);
  });

  it("rejects a household slot list that drops one of its visits", () => {
    const program = `root = Panel("Visits", [pick])\npick = SlotPicker(["g840"], @PickSlot("g840"))`;
    expect(validateProgram(program, access).errors.join(" ")).toMatch(/every slot/);
  });

  it("rejects an option listed twice", () => {
    const program = `root = Panel("Plans", [c])\nc = PlanComparison(["SPLIT", "SPLIT"], "SPLIT", @Review("SPLIT"))`;
    expect(validateProgram(program, comparison).errors.join(" ")).toMatch(/twice/);
  });

  it.each([
    ["a figure", "Save 40% on downtime", /digits/],
    ["a long title", "a".repeat(81), /long/],
    ["an ASCII time", "Start at 10:00", /digits/],
    ["an Arabic-Indic time", "Start at ١٠:٠٠", /digits/],
  ])("rejects a panel title with %s", (_label, title, error) => {
    const program = `root = Panel("${title}", [cmp])\n${cmp}`;
    expect(validateProgram(program, comparison).errors.join(" ")).toMatch(error);
  });

  it("does not call a plan that fits blocked when several plans fit", () => {
    const program = replayProgram({ ...comparison, feasibleIds: ["SPLIT", "ALL"] });
    expect(program).not.toMatch(/others are blocked/i);
    expect(program).toContain(`WhyBlocked(["ONE"])`);
  });

  it("does not demand a new option when a plan may only need entry permission", () => {
    const program = replayProgram(blocked);
    expect(program).toMatch(/entry/i);
    expect(program).not.toMatch(/new option from the crew is needed/i);
  });

  it.each([comparison, blocked, access, recovery, work])("builds a valid, richer replay program for $panel", (context) => {
    const program = replayProgram(context);
    expect(validateProgram(program, context)).toEqual({ ok: true, errors: [] });
    expect(program).toContain("Note(");
  });

  it("explains blocked options in the replay comparison", () => {
    expect(replayProgram(comparison)).toMatch(/WhyBlocked\(\["ONE", "ALL"\]\)/);
  });
});

describe("system prompt", () => {
  const prompt = systemPrompt();

  it("lists the new components and the crew action", () => {
    expect(prompt).toContain("Note(");
    expect(prompt).toContain("WhyBlocked(");
    expect(prompt).toContain("WorkSteps(");
    expect(prompt).toContain("@Work(");
  });

  it("drops generic chat guidance the library cannot render", () => {
    expect(prompt).not.toMatch(/Button\(/);
    expect(prompt).not.toMatch(/@ToAssistant\(message/);
    expect(prompt).not.toMatch(/@OpenUrl\(url/);
    expect(prompt).not.toMatch(/available steps \(@ToAssistant/);
    expect(prompt).not.toMatch(/charts for trends/);
    expect(prompt).toMatch(/Never use @ToAssistant or @OpenUrl/);
  });
});

describe("model output cleanup", () => {
  it.each([
    ["a bare program", 'root = Panel("x", [c])', 'root = Panel("x", [c])'],
    ["a fenced program", '```\nroot = Panel("x", [c])\n```', 'root = Panel("x", [c])'],
    ["an openui-lang fence after prose", 'Here is the panel:\n```openui-lang\nroot = Panel("x", [c])\n```\nDone.', 'root = Panel("x", [c])'],
    ["an unterminated fence", '```openui\nroot = Panel("x", [c])', 'root = Panel("x", [c])'],
  ])("extracts %s", (_label, raw, program) => {
    expect(extractProgram(raw)).toBe(program);
  });
});

describe("live generation", () => {
  it("sends the role-safe facts to the model", async () => {
    const live = vi.fn().mockResolvedValue(replayProgram(comparison));
    await generateView(comparison, { mode: "live", live, currentRevision: async () => 9 });
    const [, user] = live.mock.calls[0] as [string, string];
    expect(JSON.parse(user).facts).toEqual(comparison.facts);
  });

  it("shares one model call between identical concurrent requests", async () => {
    const cache = new ViewCache();
    let release: (program: string) => void = () => undefined;
    const live = vi.fn(() => new Promise<string>((resolve) => (release = resolve)));
    const deps = { mode: "live" as const, live, cache, cacheScope: "inc-1", currentRevision: async () => 9 };
    const first = generateView(comparison, deps);
    const second = generateView(comparison, deps);
    await vi.waitFor(() => expect(live).toHaveBeenCalledOnce());
    release(replayProgram(comparison));
    const [a, b] = await Promise.all([first, second]);
    expect(a.mode).toBe("live");
    expect(b).toEqual(a);
    await generateView(comparison, deps);
    expect(live).toHaveBeenCalledOnce();
  });

  it("keys the cache by case and request", async () => {
    const cache = new ViewCache();
    const live = vi.fn().mockResolvedValue(replayProgram(comparison));
    await generateView(comparison, { mode: "live", live, cache, cacheScope: "inc-1", currentRevision: async () => 9 });
    await generateView(comparison, { mode: "live", live, cache, cacheScope: "inc-2", currentRevision: async () => 9 });
    await generateView({ ...comparison, revision: 10 }, { mode: "live", live, cache, cacheScope: "inc-1", currentRevision: async () => 10 });
    expect(live).toHaveBeenCalledTimes(3);
  });

  it("retries a fallback only after its short lifetime", async () => {
    let now = 1_000;
    const cache = new ViewCache({ fallbackTtlMs: 30_000, now: () => now });
    const live = vi.fn().mockRejectedValue(new Error("down"));
    const deps = { mode: "live" as const, live, cache, cacheScope: "inc-1", currentRevision: async () => 9 };
    expect(await generateView(comparison, deps)).toMatchObject({ fallback: "provider_unavailable" });
    await generateView(comparison, deps);
    expect(live).toHaveBeenCalledOnce();
    now += 30_001;
    await generateView(comparison, deps);
    expect(live).toHaveBeenCalledTimes(2);
  });

  it("stays within its size bound and drops the least recently used entry", async () => {
    const cache = new ViewCache({ maxEntries: 2 });
    const produce = vi.fn((revision: number) => Promise.resolve({ revision, panel: "comparison", program: "p", mode: "live" } satisfies GeneratedView));
    await cache.run("a", () => produce(1));
    await cache.run("b", () => produce(2));
    await cache.run("a", () => produce(1));
    await cache.run("c", () => produce(3));
    expect(cache.size).toBe(2);
    expect(produce).toHaveBeenCalledTimes(3);
    await cache.run("a", () => produce(1));
    expect(produce).toHaveBeenCalledTimes(3);
    await cache.run("b", () => produce(2));
    expect(produce).toHaveBeenCalledTimes(4);
  });

  it("moves a regenerated fallback to the newest position", async () => {
    let now = 0;
    const cache = new ViewCache({ maxEntries: 2, fallbackTtlMs: 10, now: () => now });
    const view = (fallback?: "provider_unavailable") => Promise.resolve({ revision: 1, panel: "comparison", program: "p", mode: "replay", ...(fallback ? { fallback } : {}) } satisfies GeneratedView);
    await cache.run("a", () => view("provider_unavailable"));
    await cache.run("b", () => view());
    now = 20;
    const regenerated = vi.fn(() => view());
    await cache.run("a", regenerated);
    await cache.run("c", () => view());
    await cache.run("a", regenerated);
    expect(regenerated).toHaveBeenCalledOnce();
  });

  it("never evicts a request that is still running", async () => {
    const cache = new ViewCache({ maxEntries: 2 });
    const pending = vi.fn(() => new Promise<GeneratedView>(() => undefined));
    void cache.run("a", pending);
    void cache.run("b", pending);
    void cache.run("c", pending);
    void cache.run("a", pending);
    expect(pending).toHaveBeenCalledTimes(3);
  });

  it("forgets a request that failed so the next one runs again", async () => {
    const cache = new ViewCache();
    const produce = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue({ revision: 1, panel: "comparison", program: "p", mode: "live" });
    await expect(cache.run("a", produce)).rejects.toThrow("boom");
    await cache.run("a", produce);
    expect(produce).toHaveBeenCalledTimes(2);
  });

  it("still refuses a result whose revision changed while generating", async () => {
    const cache = new ViewCache();
    const live = vi.fn().mockResolvedValue(replayProgram(comparison));
    await expect(generateView(comparison, { mode: "live", live, cache, cacheScope: "inc-1", currentRevision: async () => 10 })).rejects.toMatchObject({ status: 409 });
  });
});
