import type { PGlite } from "@electric-sql/pglite";
import { getDb, migrate } from "./db";
import { readEnv, requireDemoReset } from "./env";
import { HARBOR, seedHarbor } from "./seed";

const SEED_KEY = Symbol.for("towerrelay.seeded");
type SeedHolder = { [SEED_KEY]?: Promise<void> };

async function ensureSeeded(db: PGlite): Promise<void> {
  const existing = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM building WHERE id = $1", [HARBOR.buildingId]);
  if ((existing.rows[0]?.n ?? 0) === 0) await seedHarbor(db);
}

/** The app database. In demo mode the synthetic Harbor House sandbox is seeded once per process. */
export async function appDb(): Promise<PGlite> {
  const env = readEnv();
  const db = await getDb(env.pgliteDataDir);
  if (env.appMode === "demo") {
    const holder = globalThis as SeedHolder;
    holder[SEED_KEY] ??= ensureSeeded(db).catch((error: unknown) => {
      delete holder[SEED_KEY];
      throw error;
    });
    await holder[SEED_KEY];
  }
  return db;
}

/** Drops and recreates the demo sandbox. Refuses outside demo mode or when reset is disabled. */
const RESET_KEY = Symbol.for("towerrelay.reset");
type ResetHolder = { [RESET_KEY]?: Promise<void> };

export async function resetSandbox(): Promise<void> {
  const env = readEnv();
  requireDemoReset(env);
  const holder = globalThis as ResetHolder;
  // Concurrent resets share one run so a drop never interleaves with seeding.
  holder[RESET_KEY] ??= (async () => {
    const db = await getDb(env.pgliteDataDir);
    await db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(db);
    await seedHarbor(db);
    (globalThis as SeedHolder)[SEED_KEY] = Promise.resolve();
  })().finally(() => {
    delete holder[RESET_KEY];
  });
  return holder[RESET_KEY];
}
