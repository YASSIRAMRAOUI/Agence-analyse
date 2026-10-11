import { sql, type SQL } from "drizzle-orm";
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

/** A list of ids as one PostgreSQL array parameter, for `column = any(…)` (an empty list matches nothing). */
export function intArray(ids: readonly number[]): SQL {
  return sql`${`{${ids.join(",")}}`}::int[]`;
}
