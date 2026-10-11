import fs from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DatabaseHandle {
  db: Db;
  kind: "postgres" | "pglite";
  close(): Promise<void>;
}

export interface DatabaseOptions {
  /** PostgreSQL connection string. When absent, an embedded PGlite database is used. */
  url?: string;
  /** PGlite data directory, or "memory://" for a throw-away in-memory database. */
  dataDir?: string;
  /** Apply pending migrations from ./drizzle (default: true). */
  migrate?: boolean;
  /** Load the reference data a new database starts with (see ./seed.ts); off by default, on for the application database. */
  seed?: boolean;
}

const MIGRATIONS_DIR = path.join(process.cwd(), "drizzle");
export const DEFAULT_PGLITE_DIR = path.join(process.cwd(), "data", "pglite");

const globalForDb = globalThis as typeof globalThis & { __agencDb?: Promise<DatabaseHandle> };

/**
 * Shared application database, opened, migrated and seeded on first use.
 * Configured with DATABASE_URL (PostgreSQL) or PGLITE_DATA_DIR (embedded).
 */
export function getDb(): Promise<Db> {
  globalForDb.__agencDb ??= openDatabase({
    url: process.env.DATABASE_URL || undefined,
    dataDir: process.env.PGLITE_DATA_DIR || undefined,
    seed: true,
  }).catch((error) => {
    globalForDb.__agencDb = undefined;
    throw error;
  });
  return globalForDb.__agencDb.then((handle) => handle.db);
}

export async function openDatabase(options: DatabaseOptions = {}): Promise<DatabaseHandle> {
  const handle = options.url ? await openPostgres(options.url) : await openPglite(options.dataDir ?? DEFAULT_PGLITE_DIR);
  try {
    if (options.migrate ?? true) await migrateDatabase(handle);
    if (options.seed) {
      // Loaded on demand: the seed uses feature services, which import this module's types.
      const { applySeeds } = await import("./seed");
      await applySeeds(handle.db);
    }
  } catch (error) {
    await handle.close();
    throw error;
  }
  return handle;
}

async function openPostgres(url: string): Promise<DatabaseHandle> {
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const pool = new Pool({ connectionString: url, max: 10 });
  const db = drizzle({ client: pool, schema });
  return { db: db as unknown as Db, kind: "postgres", close: () => pool.end() };
}

async function openPglite(dataDir: string): Promise<DatabaseHandle> {
  const inMemory = dataDir.startsWith("memory://");
  const releaseLock = inMemory ? () => {} : acquireDirectoryLock(dataDir);
  try {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const client = await PGlite.create(dataDir);
    const db = drizzle({ client, schema });
    if (!inMemory) console.info(`[db] Base PGlite embarquée : ${dataDir}`);
    return {
      db: db as unknown as Db,
      kind: "pglite",
      close: async () => {
        await client.close();
        releaseLock();
      },
    };
  } catch (error) {
    releaseLock();
    throw error;
  }
}

async function migrateDatabase(handle: DatabaseHandle): Promise<void> {
  const config = { migrationsFolder: MIGRATIONS_DIR };
  if (handle.kind === "postgres") {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(handle.db as never, config);
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(handle.db as never, config);
  }
}

/**
 * PGlite runs inside one Node.js process; two processes writing to the same
 * directory would corrupt it. A PID lock file turns that into a clear error.
 */
function acquireDirectoryLock(dataDir: string): () => void {
  fs.mkdirSync(dataDir, { recursive: true });
  const lockFile = path.join(path.dirname(path.resolve(dataDir)), `${path.basename(dataDir)}.lock`);
  try {
    const owner = Number(fs.readFileSync(lockFile, "utf8"));
    if (owner && owner !== process.pid && isProcessAlive(owner)) {
      throw new Error(
        `La base embarquée (${dataDir}) est déjà utilisée par un autre processus (PID ${owner}). ` +
          "Arrêtez-le (par exemple le serveur « npm run dev ») ou configurez DATABASE_URL pour utiliser PostgreSQL.",
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  fs.writeFileSync(lockFile, String(process.pid));
  const release = () => {
    try {
      if (Number(fs.readFileSync(lockFile, "utf8")) === process.pid) fs.unlinkSync(lockFile);
    } catch {
      // already gone
    }
  };
  process.once("exit", release);
  return release;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
