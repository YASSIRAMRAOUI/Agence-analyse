/**
 * Analytics over the projected `orders` table. Removed orders (no longer in
 * the latest export of their day) are excluded unless stated otherwise.
 *
 * "Covered" days are days for which at least one export was imported; a day
 * without export is "no data", not "zero orders".
 */
import { and, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, customers, imports, orders, sellers } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { addDays, addMonths, startOfMonth, type DateRange } from "@/lib/dates";
import { ORDERS_DATASET } from "./report";

export const ORDER_TYPE_ACQUISITION = "Acquisition";
export const ORDER_TYPE_MIGRATION = "Migration";
export const STATUS_ACTIVATED = "Activée";
export const STATUS_PENDING = "Activation";

// ---------------------------------------------------------------------------
// Coverage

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

export function coveredIn(covered: string[], range: DateRange): string[] {
  return covered.filter((d) => d >= range.from && d <= range.to);
}

// ---------------------------------------------------------------------------
// Aggregates

export interface Metrics {
  orders: number;
  amountCents: number;
  acquisitions: number;
  migrations: number;
  activated: number;
  pending: number;
  portability: number;
  agencies: number;
  sellers: number;
}

const METRICS = sql`
  count(*)::int as "orders",
  coalesce(sum(o.amount_cents), 0)::float8 as "amountCents",
  (count(*) filter (where o.order_type = ${ORDER_TYPE_ACQUISITION}))::int as "acquisitions",
  (count(*) filter (where o.order_type = ${ORDER_TYPE_MIGRATION}))::int as "migrations",
  (count(*) filter (where o.status = ${STATUS_ACTIVATED}))::int as "activated",
  (count(*) filter (where o.status = ${STATUS_PENDING}))::int as "pending",
  (count(*) filter (where o.with_portability))::int as "portability",
  count(distinct o.agency_id)::int as "agencies",
  count(distinct o.seller_id)::int as "sellers"`;

export interface OrderScope {
  agencyId?: number;
  sellerId?: number;
}

function scopeSql(scope: OrderScope): SQL {
  const parts = [sql`o.removed_at is null`];
  if (scope.agencyId != null) parts.push(sql`o.agency_id = ${scope.agencyId}`);
  if (scope.sellerId != null) parts.push(sql`o.seller_id = ${scope.sellerId}`);
  return sql.join(parts, sql` and `);
}

export async function getMetrics(db: Db, range: DateRange, scope: OrderScope = {}): Promise<Metrics> {
  const [row] = await queryRows<Metrics>(
    db,
    sql`select ${METRICS} from ${orders} o
        where ${scopeSql(scope)} and o.start_date between ${range.from} and ${range.to}`,
  );
  return row;
}

export interface DailyPoint {
  day: string;
  covered: boolean;
  orders: number;
  acquisitions: number;
  migrations: number;
  others: number;
  amountCents: number;
}

/** One point per calendar day of `range`, including days without data. */
export async function getDailySeries(db: Db, range: DateRange, scope: OrderScope = {}): Promise<DailyPoint[]> {
  return queryRows<DailyPoint>(
    db,
    sql`select d::date::text as "day",
          exists (select 1 from ${imports} i
                  where i.dataset = ${ORDERS_DATASET} and d::date between i.period_start and i.period_end) as "covered",
          count(o.id)::int as "orders",
          (count(o.id) filter (where o.order_type = ${ORDER_TYPE_ACQUISITION}))::int as "acquisitions",
          (count(o.id) filter (where o.order_type = ${ORDER_TYPE_MIGRATION}))::int as "migrations",
          (count(o.id) filter (where o.order_type is distinct from ${ORDER_TYPE_ACQUISITION}
                                 and o.order_type is distinct from ${ORDER_TYPE_MIGRATION}))::int as "others",
          coalesce(sum(o.amount_cents), 0)::float8 as "amountCents"
        from generate_series(${range.from}::date, ${range.to}::date, interval '1 day') d
        left join ${orders} o on o.start_date = d::date and ${scopeSql(scope)}
        group by d
        order by d`,
  );
}

export interface Breakdown {
  label: string;
  orders: number;
  amountCents: number;
}

type BreakdownField = "offer" | "subscription_offer" | "offer_family" | "order_type" | "status" | "migration_type";

export async function getBreakdown(
  db: Db,
  field: BreakdownField,
  range: DateRange,
  scope: OrderScope = {},
): Promise<Breakdown[]> {
  return queryRows<Breakdown>(
    db,
    sql`select coalesce(${sql.raw(`o.${field}`)}, 'Non renseigné') as "label",
          count(*)::int as "orders",
          coalesce(sum(o.amount_cents), 0)::float8 as "amountCents"
        from ${orders} o
        where ${scopeSql(scope)} and o.start_date between ${range.from} and ${range.to}
        group by 1
        order by 2 desc, 1`,
  );
}

// ---------------------------------------------------------------------------
// Dashboard

export interface AgencyDayRow {
  agencyId: number;
  code: string | null;
  name: string;
  orders: number;
  amountCents: number;
  /** Average orders per covered day over the reference days (null without reference). */
  referenceAverage: number | null;
}

export interface InactiveAgency {
  agencyId: number;
  code: string | null;
  name: string;
  /** Orders over the reference days. */
  recentOrders: number;
  lastOrderDate: string | null;
}

export interface DormantAgency {
  agencyId: number;
  code: string | null;
  name: string;
  lastOrderDate: string | null;
}

export interface PendingOrder {
  orderNumber: string;
  url: string | null;
  agencyId: number | null;
  agencyName: string | null;
  offer: string | null;
  sellerName: string | null;
}

export interface DashboardData {
  day: string;
  covered: boolean;
  /** Previous covered day, for day-over-day comparison. */
  previousDay: string | null;
  /** Up to 7 covered days before `day`, used as the "usual" level. */
  referenceDays: string[];
  current: Metrics;
  previous: Metrics | null;
  /** Metrics averaged over `referenceDays`. */
  referenceAverage: Metrics | null;
  monthToDate: { range: DateRange; metrics: Metrics; previousRange: DateRange; previous: Metrics };
  knownAgencies: number;
  daily: DailyPoint[];
  agencies: AgencyDayRow[];
  offers: Breakdown[];
  inactive: InactiveAgency[];
  newAgencies: { agencyId: number; code: string | null; name: string }[];
  dormant: DormantAgency[];
  pending: PendingOrder[];
}

const DORMANT_AFTER_DAYS = 7;

export async function getDashboard(db: Db, day: string, covered: string[]): Promise<DashboardData> {
  const before = covered.filter((d) => d < day);
  const referenceDays = before.slice(-7);
  const previousDay = before.at(-1) ?? null;
  const dayRange = { from: day, to: day };

  const current = await getMetrics(db, dayRange);
  const previous = previousDay ? await getMetrics(db, { from: previousDay, to: previousDay }) : null;
  const referenceAverage = referenceDays.length > 0 ? await averageOver(db, referenceDays) : null;

  const mtdRange = { from: startOfMonth(day), to: day };
  const previousMonthDay = addMonths(day, -1);
  const mtdPrevious = { from: startOfMonth(previousMonthDay), to: previousMonthDay };

  const [{ n: knownAgencies }] = await queryRows<{ n: number }>(
    db,
    sql`select count(*)::int as n from ${agencies} where is_active`,
  );

  const agencyRows = await queryRows<AgencyDayRow>(
    db,
    sql`with today as (
          select o.agency_id, count(*)::int as orders, coalesce(sum(o.amount_cents), 0)::float8 as amount
          from ${orders} o
          where o.removed_at is null and o.start_date = ${day} and o.agency_id is not null
          group by o.agency_id
        ), reference as (
          select o.agency_id, count(*)::float8 as orders
          from ${orders} o
          where o.removed_at is null and o.start_date = any(${pgDateArray(referenceDays)})
          group by o.agency_id
        )
        select a.id as "agencyId", a.code, a.name, t.orders, t.amount as "amountCents",
          case when ${referenceDays.length} > 0
               then coalesce(r.orders, 0) / ${Math.max(referenceDays.length, 1)}::float8 end as "referenceAverage"
        from today t
        join ${agencies} a on a.id = t.agency_id
        left join reference r on r.agency_id = t.agency_id
        order by t.orders desc, t.amount desc, a.name`,
  );

  const inactive =
    referenceDays.length === 0
      ? []
      : await queryRows<InactiveAgency>(
          db,
          sql`select a.id as "agencyId", a.code, a.name, count(*)::int as "recentOrders",
                (select max(o2.start_date)::text from ${orders} o2
                 where o2.agency_id = a.id and o2.removed_at is null and o2.start_date <= ${day}) as "lastOrderDate"
              from ${orders} o
              join ${agencies} a on a.id = o.agency_id
              where o.removed_at is null and a.is_active and o.start_date = any(${pgDateArray(referenceDays)})
                and not exists (select 1 from ${orders} t
                                where t.agency_id = a.id and t.removed_at is null and t.start_date = ${day})
              group by a.id
              order by 4 desc, a.name`,
        );

  const newAgencies = await queryRows<{ agencyId: number; code: string | null; name: string }>(
    db,
    sql`select a.id as "agencyId", a.code, a.name
        from ${agencies} a
        join ${orders} o on o.agency_id = a.id and o.removed_at is null
        group by a.id
        having min(o.start_date) = ${day}::date
        order by a.name`,
  );

  const dormant = await queryRows<DormantAgency>(
    db,
    sql`select a.id as "agencyId", a.code, a.name, max(o.start_date)::text as "lastOrderDate"
        from ${agencies} a
        left join ${orders} o on o.agency_id = a.id and o.removed_at is null and o.start_date <= ${day}
        where a.is_active
        group by a.id
        having max(o.start_date) is null or max(o.start_date) < ${addDays(day, -DORMANT_AFTER_DAYS)}::date
        order by max(o.start_date) desc nulls last, a.name`,
  );

  const pending = await db
    .select({
      orderNumber: orders.orderNumber,
      url: orders.url,
      agencyId: orders.agencyId,
      agencyName: agencies.name,
      offer: orders.subscriptionOffer,
      sellerName: sellers.name,
    })
    .from(orders)
    .leftJoin(agencies, eq(orders.agencyId, agencies.id))
    .leftJoin(sellers, eq(orders.sellerId, sellers.id))
    .where(and(isNull(orders.removedAt), eq(orders.startDate, day), eq(orders.status, STATUS_PENDING)))
    .orderBy(agencies.name, orders.orderNumber);

  return {
    day,
    covered: covered.includes(day),
    previousDay,
    referenceDays,
    current,
    previous,
    referenceAverage,
    monthToDate: {
      range: mtdRange,
      metrics: await getMetrics(db, mtdRange),
      previousRange: mtdPrevious,
      previous: await getMetrics(db, mtdPrevious),
    },
    knownAgencies,
    daily: await getDailySeries(db, { from: addDays(day, -29), to: day }),
    agencies: agencyRows,
    offers: await getBreakdown(db, "subscription_offer", dayRange),
    inactive,
    newAgencies,
    dormant,
    pending,
  };
}

/** Metrics per day, averaged over `days` (days without orders count as zero). */
async function averageOver(db: Db, days: string[]): Promise<Metrics> {
  const [totals] = await queryRows<Metrics>(
    db,
    sql`select ${METRICS} from ${orders} o where o.removed_at is null and o.start_date = any(${pgDateArray(days)})`,
  );
  const [distinctPerDay] = await queryRows<{ agencies: number; sellers: number }>(
    db,
    sql`select coalesce(sum(n_agencies), 0)::float8 as agencies, coalesce(sum(n_sellers), 0)::float8 as sellers
        from (select count(distinct o.agency_id) as n_agencies, count(distinct o.seller_id) as n_sellers
              from ${orders} o
              where o.removed_at is null and o.start_date = any(${pgDateArray(days)})
              group by o.start_date) per_day`,
  );
  const n = days.length;
  return {
    orders: totals.orders / n,
    amountCents: totals.amountCents / n,
    acquisitions: totals.acquisitions / n,
    migrations: totals.migrations / n,
    activated: totals.activated / n,
    pending: totals.pending / n,
    portability: totals.portability / n,
    agencies: distinctPerDay.agencies / n,
    sellers: distinctPerDay.sellers / n,
  };
}

function pgDateArray(days: string[]): SQL {
  return sql`${`{${days.join(",")}}`}::date[]`;
}

// ---------------------------------------------------------------------------
// Orders explorer

export interface OrderFilters {
  range: DateRange;
  agencyId?: number;
  sellerId?: number;
  orderType?: string;
  status?: string;
  offerFamily?: string;
  search?: string;
  includeRemoved?: boolean;
  limit?: number;
}

export type OrderListRow = Awaited<ReturnType<typeof listOrders>>["rows"][number];

export async function listOrders(db: Db, filters: OrderFilters) {
  const conditions: (SQL | undefined)[] = [
    gte(orders.startDate, filters.range.from),
    lte(orders.startDate, filters.range.to),
    filters.includeRemoved ? undefined : isNull(orders.removedAt),
    filters.agencyId != null ? eq(orders.agencyId, filters.agencyId) : undefined,
    filters.sellerId != null ? eq(orders.sellerId, filters.sellerId) : undefined,
    filters.orderType ? eq(orders.orderType, filters.orderType) : undefined,
    filters.status ? eq(orders.status, filters.status) : undefined,
    filters.offerFamily ? eq(orders.offerFamily, filters.offerFamily) : undefined,
  ];
  const search = filters.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push(
      or(
        ilike(orders.orderNumber, pattern),
        ilike(orders.lineNumber, pattern),
        ilike(orders.icc, pattern),
        ilike(customers.name, pattern),
        ilike(agencies.name, pattern),
        ilike(agencies.code, pattern),
        ilike(sellers.name, pattern),
      ),
    );
  }
  const limit = filters.limit ?? 5000;
  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      url: orders.url,
      startDate: orders.startDate,
      orderType: orders.orderType,
      status: orders.status,
      offer: orders.offer,
      subscriptionOffer: orders.subscriptionOffer,
      offerFamily: orders.offerFamily,
      offerType: orders.offerType,
      amountCents: orders.amountCents,
      withPortability: orders.withPortability,
      migrationType: orders.migrationType,
      paymentMode: orders.paymentMode,
      transactionCode: orders.transactionCode,
      lineNumber: orders.lineNumber,
      icc: orders.icc,
      removed: sql<boolean>`${orders.removedAt} is not null`,
      agencyId: orders.agencyId,
      agencyCode: agencies.code,
      agencyName: agencies.name,
      agencyLabel: agencies.label,
      sellerId: orders.sellerId,
      sellerName: sellers.name,
      customerName: customers.name,
      customerSfId: customers.sfId,
    })
    .from(orders)
    .leftJoin(agencies, eq(orders.agencyId, agencies.id))
    .leftJoin(sellers, eq(orders.sellerId, sellers.id))
    .leftJoin(customers, eq(orders.customerId, customers.id))
    .where(and(...conditions))
    .orderBy(desc(orders.startDate), desc(orders.orderNumber))
    .limit(limit + 1);
  return { rows: rows.slice(0, limit), truncated: rows.length > limit };
}

/** Distinct values offered by the explorer's filters. */
export async function getOrderFilterOptions(db: Db) {
  const distinct = async (column: typeof orders.orderType | typeof orders.status | typeof orders.offerFamily) =>
    (await db.selectDistinct({ value: column }).from(orders).where(sql`${column} is not null`).orderBy(column)).map(
      (r) => r.value!,
    );
  return {
    orderTypes: await distinct(orders.orderType),
    statuses: await distinct(orders.status),
    offerFamilies: await distinct(orders.offerFamily),
  };
}
