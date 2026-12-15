import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

/** Anything that can run SQL: the database itself or an open transaction. */
export type Sql = Pick<PGlite, "query" | "exec"> | Transaction;

/**
 * Runs `work` atomically. A bare database opens a transaction; an open transaction is reused,
 * so callers compose without nesting.
 */
export async function withTransaction<T>(db: Sql, work: (tx: Sql) => Promise<T>): Promise<T> {
  if ("transaction" in db && typeof db.transaction === "function") return (db as PGlite).transaction((tx) => work(tx));
  return work(db);
}

const MIGRATIONS_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), "db", "migrations");

/** Applies every pending SQL migration in file-name order, each in its own transaction. */
export async function migrate(db: PGlite, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migration (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const applied = new Set((await db.query<{ name: string }>("SELECT name FROM schema_migration")).rows.map((row) => row.name));
  const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.query("INSERT INTO schema_migration (name) VALUES ($1)", [file]);
    });
    ran.push(file);
  }
  return ran;
}

/** Creates a migrated PostgreSQL instance. An empty data dir keeps it in memory. */
export async function createDb(dataDir = ""): Promise<PGlite> {
  const db = dataDir ? new PGlite(dataDir) : new PGlite();
  await migrate(db);
  return db;
}

const DB_KEY = Symbol.for("towerrelay.db");
type DbHolder = { [DB_KEY]?: Promise<PGlite> };

/**
 * The process-wide database. Held on globalThis so every route bundle in one Node
 * process shares a single instance.
 */
export function getDb(dataDir = ""): Promise<PGlite> {
  const holder = globalThis as DbHolder;
  holder[DB_KEY] ??= createDb(dataDir).catch((error: unknown) => {
    delete holder[DB_KEY];
    throw error;
  });
  return holder[DB_KEY];
}
