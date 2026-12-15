/**
 * Server-only environment access. Importing this module in a browser bundle throws,
 * so a server variable can never ship to the client by accident.
 */
if (typeof window !== "undefined") {
  throw new Error("src/server/env.ts is server-only and was imported in a browser bundle.");
}

export type AppMode = "demo" | "production";
export type GenerationMode = "replay" | "live";

export interface AppEnv {
  readonly appMode: AppMode;
  readonly demoResetEnabled: boolean;
  readonly generationMode: GenerationMode;
  readonly hasModelKey: boolean;
  readonly modelBaseUrl: string;
  readonly modelName: string;
  readonly modelTimeoutMs: number;
  readonly pgliteDataDir: string;
  readonly appOrigin: string;
}

type RawEnv = Readonly<Record<string, string | undefined>>;

const SECRET_NAME = /(KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL|CREDENTIAL)/i;
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_TIMEOUT_MS = 30_000;

export class EnvError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid environment: ${problems.join("; ")}`);
    this.name = "EnvError";
  }
}

export class DemoModeRequiredError extends Error {
  constructor(feature: string) {
    super(`${feature} is only available in demo mode.`);
    this.name = "DemoModeRequiredError";
  }
}

function flag(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1";
}

/** Returns every problem found. An empty list means the environment is usable. */
export function validateEnv(raw: RawEnv): string[] {
  const problems: string[] = [];
  for (const name of Object.keys(raw)) {
    if (name.startsWith("NEXT_PUBLIC_") && SECRET_NAME.test(name)) {
      problems.push(`${name} looks like a secret but is exposed to the browser by its NEXT_PUBLIC_ prefix`);
    }
  }
  const mode = raw.APP_MODE ?? "production";
  if (mode !== "demo" && mode !== "production") problems.push("APP_MODE must be demo or production");
  if (mode === "production" && flag(raw.DEMO_RESET_ENABLED, false)) {
    problems.push("DEMO_RESET_ENABLED must be false when APP_MODE is production");
  }
  const generation = raw.GENERATION_MODE ?? "replay";
  if (generation !== "replay" && generation !== "live") problems.push("GENERATION_MODE must be replay or live");
  if (generation === "live" && !raw.THESYS_API_KEY) problems.push("GENERATION_MODE=live requires THESYS_API_KEY");
  if (generation === "live" && !raw.MODEL_NAME) problems.push("GENERATION_MODE=live requires MODEL_NAME");
  const timeout = raw.MODEL_TIMEOUT_MS;
  if (timeout !== undefined && timeout !== "") {
    const parsed = Number(timeout);
    if (!Number.isInteger(parsed) || parsed < 1000 || parsed > MAX_TIMEOUT_MS) {
      problems.push(`MODEL_TIMEOUT_MS must be an integer from 1000 to ${MAX_TIMEOUT_MS}`);
    }
  }
  return problems;
}

export function readEnv(raw: RawEnv = process.env): AppEnv {
  const problems = validateEnv(raw);
  if (problems.length > 0) throw new EnvError(problems);
  const appMode = (raw.APP_MODE ?? "production") as AppMode;
  return {
    appMode,
    demoResetEnabled: appMode === "demo" && flag(raw.DEMO_RESET_ENABLED, false),
    generationMode: (raw.GENERATION_MODE ?? "replay") as GenerationMode,
    hasModelKey: Boolean(raw.THESYS_API_KEY),
    modelBaseUrl: raw.MODEL_BASE_URL || "https://api.thesys.dev/v1",
    modelName: raw.MODEL_NAME ?? "",
    modelTimeoutMs: raw.MODEL_TIMEOUT_MS ? Number(raw.MODEL_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS,
    pgliteDataDir: raw.PGLITE_DATA_DIR ?? "",
    appOrigin: raw.APP_ORIGIN || "http://localhost:3000",
  };
}

/** Throws unless the app runs in demo mode. Guards the role picker, fixture clock and lab pages. */
export function requireDemoMode(env: AppEnv, feature: string): void {
  if (env.appMode !== "demo") throw new DemoModeRequiredError(feature);
}

/** Throws unless sandbox reset is explicitly allowed in demo mode. */
export function requireDemoReset(env: AppEnv): void {
  requireDemoMode(env, "Sandbox reset");
  if (!env.demoResetEnabled) throw new DemoModeRequiredError("Sandbox reset (DEMO_RESET_ENABLED)");
}

/** The model key is read only at the moment of a live call and never returned to callers. */
export function readModelKey(raw: RawEnv = process.env): string | undefined {
  return raw.THESYS_API_KEY || undefined;
}
