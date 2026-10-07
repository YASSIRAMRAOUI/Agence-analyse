import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, orders, sellers } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { previousPeriod, type DateRange } from "@/lib/dates";
import { ORDER_TYPE_ACQUISITION, ORDER_TYPE_MIGRATION } from "@/features/orders/queries";

export interface SellerPeriodRow {
  id: number;
  name: string;
  /** Agencies the seller created orders for in the period ("·"-separated). */
  agencies: { id: number; name: string }[];
  orders: number;
  acquisitions: number;
  migrations: number;
  amountCents: number;
  activeDays: number;
  previousOrders: number;
  lastOrderDate: string | null;
}

export async function getSellerPeriodStats(db: Db, range: DateRange): Promise<SellerPeriodRow[]> {
  const prev = previousPeriod(range);
  return queryRows<SellerPeriodRow>(
    db,
    sql`with cur as (
          select o.seller_id, count(*)::int as orders,
            (count(*) filter (where o.order_type = ${ORDER_TYPE_ACQUISITION}))::int as acquisitions,
            (count(*) filter (where o.order_type = ${ORDER_TYPE_MIGRATION}))::int as migrations,
            coalesce(sum(o.amount_cents), 0)::float8 as amount,
            count(distinct o.start_date)::int as active_days,
            coalesce(json_agg(distinct jsonb_build_object('id', a.id, 'name', a.name))
                     filter (where a.id is not null), '[]') as agencies
          from ${orders} o
          left join ${agencies} a on a.id = o.agency_id
          where o.removed_at is null and o.start_date between ${range.from} and ${range.to}
          group by o.seller_id
        ), prev as (
          select o.seller_id, count(*)::int as orders
          from ${orders} o
          where o.removed_at is null and o.start_date between ${prev.from} and ${prev.to}
          group by o.seller_id
        ), seen as (
          select o.seller_id, max(o.start_date)::text as last_date
          from ${orders} o
          where o.removed_at is null and o.start_date <= ${range.to}
          group by o.seller_id
        )
        select s.id, s.name, coalesce(cur.agencies, '[]') as agencies,
          coalesce(cur.orders, 0) as orders, coalesce(cur.acquisitions, 0) as acquisitions,
          coalesce(cur.migrations, 0) as migrations, coalesce(cur.amount, 0) as "amountCents",
          coalesce(cur.active_days, 0) as "activeDays", coalesce(prev.orders, 0) as "previousOrders",
          seen.last_date as "lastOrderDate"
        from ${sellers} s
        left join cur on cur.seller_id = s.id
        left join prev on prev.seller_id = s.id
        left join seen on seen.seller_id = s.id
        where seen.last_date is not null
        order by orders desc, "amountCents" desc, s.name`,
  );
}
