import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, orders, sellers } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { previousPeriod, startOfMonth, type DateRange } from "@/lib/dates";
import { ORDER_TYPE_ACQUISITION, ORDER_TYPE_MIGRATION } from "@/features/orders/queries";

export interface AgencyPeriodRow {
  id: number;
  code: string | null;
  name: string;
  zone: string | null;
  city: string | null;
  manager: string | null;
  isActive: boolean;
  monthlyTarget: number | null;
  orders: number;
  acquisitions: number;
  migrations: number;
  amountCents: number;
  /** Days of the period with at least one order. */
  activeDays: number;
  /** Orders in the period of the same length just before. */
  previousOrders: number;
  /** Orders from the 1st of the month of `range.to` up to `range.to` (for the monthly target). */
  monthOrders: number;
  lastOrderDate: string | null;
  firstOrderDate: string | null;
  /** Orders per covered day of the period, in order (sparkline). */
  daily: number[];
}

/** One row per agency (including agencies without orders in the period). */
export async function getAgencyPeriodStats(db: Db, range: DateRange, coveredDays: string[]): Promise<AgencyPeriodRow[]> {
  const prev = previousPeriod(range);
  const monthFrom = startOfMonth(range.to);
  const rows = await queryRows<Omit<AgencyPeriodRow, "daily">>(
    db,
    sql`with cur as (
          select o.agency_id, count(*)::int as orders,
            (count(*) filter (where o.order_type = ${ORDER_TYPE_ACQUISITION}))::int as acquisitions,
            (count(*) filter (where o.order_type = ${ORDER_TYPE_MIGRATION}))::int as migrations,
            coalesce(sum(o.amount_cents), 0)::float8 as amount,
            count(distinct o.start_date)::int as active_days
          from ${orders} o
          where o.removed_at is null and o.start_date between ${range.from} and ${range.to}
          group by o.agency_id
        ), prev as (
          select o.agency_id, count(*)::int as orders
          from ${orders} o
          where o.removed_at is null and o.start_date between ${prev.from} and ${prev.to}
          group by o.agency_id
        ), month as (
          select o.agency_id, count(*)::int as orders
          from ${orders} o
          where o.removed_at is null and o.start_date between ${monthFrom} and ${range.to}
          group by o.agency_id
        ), seen as (
          select o.agency_id, max(o.start_date)::text as last_date, min(o.start_date)::text as first_date
          from ${orders} o
          where o.removed_at is null and o.start_date <= ${range.to}
          group by o.agency_id
        )
        select a.id, a.code, a.name, a.zone, a.city, a.manager, a.is_active as "isActive",
          a.monthly_target as "monthlyTarget",
          coalesce(cur.orders, 0) as orders, coalesce(cur.acquisitions, 0) as acquisitions,
          coalesce(cur.migrations, 0) as migrations, coalesce(cur.amount, 0) as "amountCents",
          coalesce(cur.active_days, 0) as "activeDays", coalesce(prev.orders, 0) as "previousOrders",
          coalesce(month.orders, 0) as "monthOrders",
          seen.last_date as "lastOrderDate", seen.first_date as "firstOrderDate"
        from ${agencies} a
        left join cur on cur.agency_id = a.id
        left join prev on prev.agency_id = a.id
        left join month on month.agency_id = a.id
        left join seen on seen.agency_id = a.id
        order by orders desc, "amountCents" desc, a.name`,
  );

  const days = coveredDays.filter((d) => d >= range.from && d <= range.to);
  const position = new Map(days.map((d, i) => [d, i]));
  const counts = await queryRows<{ agencyId: number; day: string; n: number }>(
    db,
    sql`select o.agency_id as "agencyId", o.start_date::text as day, count(*)::int as n
        from ${orders} o
        where o.removed_at is null and o.agency_id is not null
          and o.start_date between ${range.from} and ${range.to}
        group by 1, 2`,
  );
  const daily = new Map<number, number[]>();
  for (const c of counts) {
    const i = position.get(c.day);
    if (i === undefined) continue;
    let series = daily.get(c.agencyId);
    if (!series) daily.set(c.agencyId, (series = new Array(days.length).fill(0)));
    series[i] = c.n;
  }
  return rows.map((r) => ({ ...r, daily: daily.get(r.id) ?? new Array(days.length).fill(0) }));
}

export async function getAgency(db: Db, id: number) {
  const [agency] = await db.select().from(agencies).where(eq(agencies.id, id));
  if (!agency) return null;
  const [seen] = await queryRows<{
    firstOrderDate: string | null;
    lastOrderDate: string | null;
    totalOrders: number;
    /** URL of one of the agency's orders, to build Salesforce links. */
    sampleOrderUrl: string | null;
  }>(
    db,
    sql`select min(start_date)::text as "firstOrderDate", max(start_date)::text as "lastOrderDate", count(*)::int as "totalOrders",
          max(url) as "sampleOrderUrl"
        from ${orders} where agency_id = ${id} and removed_at is null`,
  );
  return { ...agency, ...seen };
}

export interface AgencySellerRow {
  sellerId: number;
  name: string;
  orders: number;
  amountCents: number;
  lastOrderDate: string;
}

export async function getAgencySellers(db: Db, agencyId: number, range: DateRange): Promise<AgencySellerRow[]> {
  return queryRows<AgencySellerRow>(
    db,
    sql`select s.id as "sellerId", s.name, count(*)::int as orders,
          coalesce(sum(o.amount_cents), 0)::float8 as "amountCents", max(o.start_date)::text as "lastOrderDate"
        from ${orders} o
        join ${sellers} s on s.id = o.seller_id
        where o.removed_at is null and o.agency_id = ${agencyId}
          and o.start_date between ${range.from} and ${range.to}
        group by s.id
        order by orders desc, s.name`,
  );
}

/** Resolves the agency of a report row the same way imports do: Salesforce id, then code, then label. */
export async function getAgencyResolver(db: Db) {
  const rows = await db.select({ id: agencies.id, sfId: agencies.sfId, code: agencies.code, label: agencies.label }).from(agencies);
  const bySfId = new Map(rows.flatMap((a) => (a.sfId ? [[a.sfId, a.id] as const] : [])));
  const byCode = new Map(rows.flatMap((a) => (a.code ? [[a.code, a.id] as const] : [])));
  const byLabel = new Map(rows.map((a) => [a.label, a.id] as const));
  return (ref: { agencySfId: string | null; agencyCode: string | null; agencyLabel: string | null }) =>
    (ref.agencySfId && bySfId.get(ref.agencySfId)) ||
    (ref.agencyCode && byCode.get(ref.agencyCode)) ||
    (ref.agencyLabel && byLabel.get(ref.agencyLabel)) ||
    null;
}

export async function getAgencyOptions(db: Db) {
  return db
    .select({ id: agencies.id, code: agencies.code, name: agencies.name })
    .from(agencies)
    .orderBy(agencies.name);
}
