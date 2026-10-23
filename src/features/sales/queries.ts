/**
 * Sales of the followed agencies over a period: the orders of the daily
 * report whose offer is a known forfait and that count as a sale. Shared by
 * the dashboard and the agencies tab.
 */
import { and, asc, between, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, imports, offers, orders, plans, productTypes, sellers } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { ORDERS_DATASET } from "@/features/orders/report";
import { offerKey } from "@/features/tracking/classify";
import { isSale } from "@/features/tracking/rules";
import type { DateRange } from "@/lib/dates";

export interface Sale {
  day: string;
  agencyId: number;
  /** Null when the report names no seller. */
  sellerId: number | null;
  typeId: number;
  /** Forfait of the offer sold; null when its line of the list has none. */
  planId: number | null;
  /** Line of the forfaits list (the désignation) the order's offer is. */
  offerId: number;
}

export interface SalesData {
  range: DateRange;
  /** Followed agencies, by name. */
  agencies: { id: number; code: string | null; name: string }[];
  /** Types de forfait, in catalogue order. */
  types: { id: number; name: string }[];
  /** Forfaits of those types, in catalogue order. */
  plans: { id: number; typeId: number; name: string }[];
  /** Lines of the forfaits list (désignations). */
  offers: { id: number; designation: string; typeId: number; planId: number | null }[];
  /** Users of the followed agencies, and anyone who sold there in the period. */
  sellers: { id: number; name: string; login: string | null; agencyId: number | null; isActive: boolean }[];
  sales: Sale[];
  /** Offers ordered in the period at the followed agencies that the forfaits list does not know (not counted), most frequent first. */
  unknownOffers: { offer: string; orders: number }[];
  /** Days of the period for which a daily report was imported. */
  coveredDays: string[];
}

export async function getFollowedAgencies(db: Db) {
  return db
    .select({ id: agencies.id, code: agencies.code, name: agencies.name })
    .from(agencies)
    .where(eq(agencies.isActive, true))
    .orderBy(asc(agencies.name));
}

export async function getProductTypes(db: Db) {
  return db
    .select({ id: productTypes.id, name: productTypes.name })
    .from(productTypes)
    .orderBy(asc(productTypes.sortOrder), asc(productTypes.name));
}

/** Days of `range` covered by an import of the daily report, ascending. */
export async function getCoveredDaysIn(db: Db, range: DateRange): Promise<string[]> {
  const rows = await queryRows<{ day: string }>(
    db,
    sql`select distinct d::date::text as day
        from ${imports} i,
          generate_series(greatest(i.period_start, ${range.from}::date), least(i.period_end, ${range.to}::date), interval '1 day') d
        where i.dataset = ${ORDERS_DATASET} and i.period_start <= ${range.to} and i.period_end >= ${range.from}
        order by 1`,
  );
  return rows.map((r) => r.day);
}

/** The forfaits list, and how an order's « Offre » is recognised in it. */
export async function getCatalog(db: Db) {
  const types = await getProductTypes(db);
  const planRows = await db
    .select({ id: plans.id, typeId: plans.productTypeId, name: plans.name })
    .from(plans)
    .orderBy(asc(plans.sortOrder), asc(plans.name));
  const offerRows = await db
    .select({ id: offers.id, key: offers.key, designation: offers.designation, typeId: offers.productTypeId, planId: offers.planId })
    .from(offers)
    .orderBy(asc(offers.designation));
  const byKey = new Map(offerRows.map((o) => [o.key, o]));
  /** The line of the forfaits list an order's « Offre » is; reports repeat a few spellings many times. */
  const lineOf = new Map<string, (typeof offerRows)[number] | undefined>();
  const classify = (offer: string) => {
    if (!lineOf.has(offer)) lineOf.set(offer, byKey.get(offerKey(offer)));
    return lineOf.get(offer);
  };
  return { types, plans: planRows, offers: offerRows.map(({ id, designation, typeId, planId }) => ({ id, designation, typeId, planId })), classify };
}

export async function getSales(db: Db, range: DateRange): Promise<SalesData> {
  const followed = await getFollowedAgencies(db);
  const { types, plans: planRows, offers: offerRows, classify } = await getCatalog(db);

  const sales: Sale[] = [];
  const unknown = new Map<string, number>();
  if (followed.length > 0) {
    const rows = await db
      .select({
        day: orders.startDate,
        agencyId: orders.agencyId,
        sellerId: orders.sellerId,
        offer: orders.offer,
        migrationType: orders.migrationType,
      })
      .from(orders)
      .where(
        and(
          isNull(orders.removedAt),
          between(orders.startDate, range.from, range.to),
          inArray(
            orders.agencyId,
            followed.map((a) => a.id),
          ),
        ),
      );
    for (const row of rows) {
      if (!row.offer) continue;
      const line = classify(row.offer);
      if (!line) {
        unknown.set(row.offer, (unknown.get(row.offer) ?? 0) + 1);
      } else if (isSale(row.migrationType)) {
        sales.push({ day: row.day, agencyId: row.agencyId!, sellerId: row.sellerId, typeId: line.typeId, planId: line.planId, offerId: line.id });
      }
    }
  }

  const followedIds = new Set(followed.map((a) => a.id));
  const sold = new Set(sales.map((s) => s.sellerId));
  const sellerRows = (
    await db
      .select({ id: sellers.id, name: sellers.name, login: sellers.login, agencyId: sellers.agencyId, isActive: sellers.isActive })
      .from(sellers)
      .orderBy(asc(sellers.name))
  ).filter((s) => sold.has(s.id) || (s.isActive && s.agencyId != null && followedIds.has(s.agencyId)));

  return {
    range,
    agencies: followed,
    types,
    plans: planRows,
    offers: offerRows,
    sellers: sellerRows,
    sales,
    unknownOffers: [...unknown].map(([offer, n]) => ({ offer, orders: n })).sort((a, b) => b.orders - a.orders),
    coveredDays: await getCoveredDaysIn(db, range),
  };
}
