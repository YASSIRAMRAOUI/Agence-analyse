import { connection } from "next/server";
import { getDb, type Db } from "./client";

/**
 * Database access for Server Components and route handlers.
 *
 * Waits for a real request first, so that no query ever runs while Next.js
 * prerenders a page: data pages are always rendered per request, and the
 * embedded PGlite reads the clock synchronously during queries, which
 * prerendering forbids.
 */
export async function getRequestDb(): Promise<Db> {
  await connection();
  return getDb();
}
