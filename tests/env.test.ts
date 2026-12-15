import { describe, expect, it } from "vitest";
import { DemoModeRequiredError, EnvError, readEnv, requireDemoMode, requireDemoReset, validateEnv } from "@/server/env";

describe("server environment", () => {
  it("rejects a secret exposed through a NEXT_PUBLIC_ prefix", () => {
    const problems = validateEnv({ NEXT_PUBLIC_THESYS_API_KEY: "x" });
    expect(problems.join()).toMatch(/NEXT_PUBLIC_THESYS_API_KEY/);
  });

  it("allows public non-secret variables", () => {
    expect(validateEnv({ NEXT_PUBLIC_BUILD_LABEL: "demo" })).toEqual([]);
  });

  it("refuses live generation without a key or model", () => {
    const problems = validateEnv({ GENERATION_MODE: "live" });
    expect(problems).toHaveLength(2);
  });

  it("refuses demo reset in production", () => {
    expect(() => readEnv({ APP_MODE: "production", DEMO_RESET_ENABLED: "true" })).toThrow(EnvError);
  });

  it("fails closed: production mode, no reset and replay generation by default", () => {
    const env = readEnv({});
    expect(env.appMode).toBe("production");
    expect(env.demoResetEnabled).toBe(false);
    expect(() => requireDemoMode(env, "Demo seats")).toThrow(DemoModeRequiredError);
    expect(env.generationMode).toBe("replay");
    expect(env.hasModelKey).toBe(false);
  });

  it("never returns the model key on the env object", () => {
    const env = readEnv({ THESYS_API_KEY: "secret-value" });
    expect(JSON.stringify(env)).not.toContain("secret-value");
  });

  it("guards demo-only features outside demo mode", () => {
    const production = readEnv({ APP_MODE: "production" });
    expect(() => requireDemoMode(production, "Role picker")).toThrow(DemoModeRequiredError);
    expect(() => requireDemoReset(production)).toThrow(DemoModeRequiredError);
  });

  it("requires the reset flag even in demo mode", () => {
    const demo = readEnv({ APP_MODE: "demo", DEMO_RESET_ENABLED: "false" });
    expect(() => requireDemoMode(demo, "Role picker")).not.toThrow();
    expect(() => requireDemoReset(demo)).toThrow(DemoModeRequiredError);
  });

  it("rejects an out-of-range model timeout", () => {
    expect(validateEnv({ MODEL_TIMEOUT_MS: "50" })).toHaveLength(1);
  });
});

describe("server environment in a browser", () => {
  it("throws when the module loads where window exists", async () => {
    const g = globalThis as { window?: unknown };
    g.window = {};
    try {
      await expect(import("@/server/env?browser" as string)).rejects.toThrow(/server-only/);
    } finally {
      delete g.window;
    }
  });
});
