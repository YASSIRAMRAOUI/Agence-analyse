import type { SQL } from "drizzle-orm";
import type { Db } from "./client";

/**
 * Runs a raw SQL query and returns its rows. In raw queries, cast counts to
 * `::int`, sums to `::float8` and dates to `::text` so that PostgreSQL and
 * PGlite return the same JavaScript types.
 */
export async function queryRows<T>(db: Db, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as unknown as { rows: T[] };
  return result.rows;
}
