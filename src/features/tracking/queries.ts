/**
 * Loads what the monthly follow-up needs (followed agencies, users, objectives,
 * orders of the month) and hands it to `computeTracking`.
 */
import { and, asc, between, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, imports, indicators, objectives, offers, orders, plans, productTypes, sellers } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { indicatorDefs } from "@/features/objectives/defaults";
import { ORDERS_DATASET } from "@/features/orders/report";
import { getCoveredDaysIn } from "@/features/sales/queries";
import { endOfMonth, startOfMonth } from "@/lib/dates";
import { monthProgress, WORKING_CALENDAR } from "./calendar";
import { buildOfferClassifier } from "./classify";
import { computeTracking, monthAgencyBySeller, type OrderFact, type TrackingReport } from "./compute";

/** Months that have a daily report or objectives, most recent first (first day of each month). */
export async function getTrackingMonths(db: Db): Promise<string[]> {
  const rows = await queryRows<{ month: string }>(
    db,
    sql`select distinct date_trunc('month', d)::date::text as month
        from ${imports} i, generate_series(i.period_start, i.period_end, interval '1 day') d
        where i.dataset = ${ORDERS_DATASET}
        union
        select distinct o.month::text from ${objectives} o
        order by 1 desc`,
  );
  return rows.map((r) => r.month);
}

export interface TrackingRequest {
  /** Any day of the month. */
  month: string;
}

export interface TrackingResult {
  report: TrackingReport;
  /** Last day of the month covered by an import: the day the figures stop at. */
  lastCoveredDay: string | null;
}

/** The month of the followed agencies against the objectives of their users. */
export async function getTrackingReport(db: Db, request: TrackingRequest): Promise<TrackingResult> {
  const start = startOfMonth(request.month);
  const coveredDays = await getCoveredDaysIn(db, { from: start, to: endOfMonth(start) });
  const lastCoveredDay = coveredDays.at(-1) ?? null;
  const progress = monthProgress(start, lastCoveredDay, WORKING_CALENDAR);

  const agencyRows = await db
    .select({ id: agencies.id, code: agencies.code, name: agencies.name })
    .from(agencies)
    .where(eq(agencies.isActive, true))
    .orderBy(asc(agencies.name));
  const followed = new Set(agencyRows.map((a) => a.id));

  const sellerRows = await db
    .select({ id: sellers.id, name: sellers.name, agencyId: sellers.agencyId, isActive: sellers.isActive })
    .from(sellers);
  const objectiveRows = await db
    .select({
      id: objectives.id,
      sellerId: objectives.sellerId,
      indicatorId: objectives.indicatorId,
      agencyId: objectives.agencyId,
      value: objectives.value,
    })
    .from(objectives)
    .where(eq(objectives.month, start));
  const monthAgency = monthAgencyBySeller(objectiveRows);

  // Users of the followed agencies: their sales count for them wherever they were made.
  const ownSellerIds = sellerRows
    .filter((s) => {
      const agencyId = monthAgency.get(s.id) ?? s.agencyId;
      return agencyId != null && followed.has(agencyId);
    })
    .map((s) => s.id);

  const classify = buildOfferClassifier(
    await db.select({ key: offers.key, productTypeId: offers.productTypeId, planId: offers.planId }).from(offers),
  );
  const facts: OrderFact[] = [];
  if (progress.asOf && followed.size > 0) {
    const rows = await db
      .select({
        agencyId: orders.agencyId,
        sellerId: orders.sellerId,
        day: orders.startDate,
        orderType: orders.orderType,
        migrationType: orders.migrationType,
        offer: orders.offer,
      })
      .from(orders)
      .where(
        and(
          isNull(orders.removedAt),
          between(orders.startDate, start, progress.asOf),
          or(inArray(orders.agencyId, [...followed]), ownSellerIds.length > 0 ? inArray(orders.sellerId, ownSellerIds) : undefined),
        ),
      );
    for (const row of rows) {
      const offerClass = classify(row.offer);
      facts.push({ ...row, productTypeId: offerClass?.productTypeId ?? null, planId: offerClass?.planId ?? null });
    }
  }

  const typeRows = await db.select({ id: productTypes.id, name: productTypes.name, sortOrder: productTypes.sortOrder }).from(productTypes);
  const planRows = await db
    .select({ id: plans.id, productTypeId: plans.productTypeId, name: plans.name, sortOrder: plans.sortOrder })
    .from(plans);
  const report = computeTracking({
    progress,
    calendar: WORKING_CALENDAR,
    indicators: indicatorDefs(
      await db.select({ id: indicators.id, name: indicators.name, sortOrder: indicators.sortOrder }).from(indicators),
      typeRows,
      planRows,
    ),
    agencies: agencyRows,
    sellers: sellerRows,
    objectives: objectiveRows,
    facts,
    coveredDays: new Set(coveredDays),
    productTypes: typeRows,
    plans: planRows,
  });
  return { report, lastCoveredDay };
}
