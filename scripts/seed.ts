/**
 * Seeds the synthetic Harbor House sandbox into a persistent PGlite folder.
 * Usage: PGLITE_DATA_DIR=.data/harbor pnpm seed
 */
import { createDb } from "../src/server/db";
import { seedHarbor } from "../src/server/seed";

const dataDir = process.env.PGLITE_DATA_DIR;
if (!dataDir) {
  console.error("Set PGLITE_DATA_DIR to the folder that should hold the seeded database.");
  process.exit(1);
}
const db = await createDb(dataDir);
const existing = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM building WHERE id = 'hh'");
if ((existing.rows[0]?.n ?? 0) > 0) {
  console.log("Harbor House is already seeded in this folder. Delete the folder to start over.");
} else {
  const result = await seedHarbor(db);
  console.log(`Seeded Harbor House (synthetic): 48 homes, case ${result.incidentId}, 3 authorized options.`);
}
await db.close();
