/**
 * Drops and reseeds the synthetic Harbor House sandbox in a persistent PGlite folder.
 * Refuses unless APP_MODE=demo and DEMO_RESET_ENABLED=true, the same guard as the reset route.
 * Usage: APP_MODE=demo DEMO_RESET_ENABLED=true PGLITE_DATA_DIR=.data/harbor pnpm demo:reset
 * Stop the server that uses the folder first: PGlite allows one process per data folder.
 */
import { createDb, migrate } from "../src/server/db";
import { readEnv, requireDemoReset } from "../src/server/env";
import { seedHarbor } from "../src/server/seed";

try {
  const env = readEnv();
  requireDemoReset(env);
  if (!env.pgliteDataDir) throw new Error("Set PGLITE_DATA_DIR to the sandbox folder. An in-memory sandbox is reset by restarting the server.");
  const db = await createDb(env.pgliteDataDir);
  await db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate(db);
  const result = await seedHarbor(db);
  await db.close();
  console.log(`Reset Harbor House (synthetic): 48 homes, case ${result.incidentId}, revision 0.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Reset failed.");
  process.exit(1);
}
