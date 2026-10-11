/**
 * Coverage of the daily report: the days for which at least one export was
 * imported. A day without export is "no data", not "zero orders".
 */
import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { imports } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { ORDERS_DATASET } from "./report";

/** Every day covered by at least one import, ascending. */
export async function getCoveredDays(db: Db): Promise<string[]> {
  const rows = await queryRows<{ day: string }>(
    db,
    sql`select distinct d::date::text as day
        from ${imports} i, generate_series(i.period_start, i.period_end, interval '1 day') d
        where i.dataset = ${ORDERS_DATASET}
        order by 1`,
  );
  return rows.map((r) => r.day);
}
