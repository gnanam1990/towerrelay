/**
 * Validates the current environment and refuses secrets exposed to the browser.
 * Usage: pnpm check:env
 */
import { validateEnv } from "../src/server/env";

const problems = validateEnv(process.env);
if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exit(1);
}
const mode = process.env.GENERATION_MODE ?? "replay";
console.log(`✓ Environment valid (APP_MODE=${process.env.APP_MODE ?? "demo"}, GENERATION_MODE=${mode}, model key ${process.env.THESYS_API_KEY ? "present" : "absent"})`);
