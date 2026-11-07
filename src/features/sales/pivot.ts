/**
 * Views of the sales of a period: per agency and user, and over time (by day
 * or by week). Pure functions over `SalesData`.
 */
import { addDays, parseIso, type DateRange } from "@/lib/dates";
import type { Sale, SalesData } from "./queries";

export const UNKNOWN_SELLER = "Vendeur non renseigné";

export interface SellerSales {
  sellerId: number | null;
  name: string;
  login: string | null;
  /** True for a user of the agency; false for someone else who sold there. */
  attached: boolean;
  /** Sales by type de forfait id. */
  byType: Record<number, number>;
  total: number;
}

export interface AgencySales {
  agencyId: number;
  code: string | null;
  name: string;
  byType: Record<number, number>;
  total: number;
  /** Its users first, then the others who sold there. */
  sellers: SellerSales[];
}

export interface SalesSummary {
  agencies: AgencySales[];
  byType: Record<number, number>;
  total: number;
}

const keep = (typeId: number | null) => (sale: Sale) => typeId == null || sale.typeId === typeId;

function tally(byType: Record<number, number>, typeId: number) {
  byType[typeId] = (byType[typeId] ?? 0) + 1;
}

/** Sales per agency, and per seller inside each agency; `typeId` keeps one type de forfait. */
export function summarize(data: SalesData, typeId: number | null = null): SalesSummary {
  const sellerById = new Map(data.sellers.map((s) => [s.id, s]));
  const summary: SalesSummary = { agencies: [], byType: {}, total: 0 };
  const byAgency = new Map<number, AgencySales>();
  const rows = new Map<string, SellerSales>();
  const row = (agency: AgencySales, sellerId: number | null): SellerSales => {
    const key = `${agency.agencyId}:${sellerId}`;
    let seller = rows.get(key);
    if (!seller) {
      const known = sellerId == null ? undefined : sellerById.get(sellerId);
      seller = {
        sellerId,
        name: known?.name ?? UNKNOWN_SELLER,
        login: known?.login ?? null,
        attached: known?.agencyId === agency.agencyId,
        byType: {},
        total: 0,
      };
      rows.set(key, seller);
      agency.sellers.push(seller);
    }
    return seller;
  };

  for (const a of data.agencies) {
    const agency: AgencySales = { agencyId: a.id, code: a.code, name: a.name, byType: {}, total: 0, sellers: [] };
    byAgency.set(a.id, agency);
    summary.agencies.push(agency);
    // Users of the agency are listed even without a sale.
    for (const s of data.sellers) if (s.isActive && s.agencyId === a.id) row(agency, s.id);
  }
  for (const sale of data.sales.filter(keep(typeId))) {
    const agency = byAgency.get(sale.agencyId);
    if (!agency) continue;
    for (const target of [summary, agency, row(agency, sale.sellerId)]) {
      tally(target.byType, sale.typeId);
      target.total++;
    }
  }
  for (const agency of summary.agencies) {
    agency.sellers.sort((a, b) => Number(b.attached) - Number(a.attached) || b.total - a.total || a.name.localeCompare(b.name, "fr"));
  }
  return summary;
}

export type Granularity = "day" | "week";

export interface Bucket {
  /** First day of the bucket. */
  from: string;
  to: string;
  /** ISO week number, for weeks. */
  week: number | null;
  /** False when no daily report covers the bucket: its zeros are missing data. */
  covered: boolean;
}

export interface TimeSeries {
  buckets: Bucket[];
  rows: { id: number; name: string; counts: number[]; total: number }[];
  totals: number[];
  total: number;
}

/** ISO 8601 week number of a day (weeks start on Monday). */
export function isoWeek(day: string): number {
  const date = parseIso(day);
  const weekday = (date.getUTCDay() + 6) % 7;
  // The Thursday of the week decides the year the week belongs to.
  const thursday = new Date(date.getTime() + (3 - weekday) * 86_400_000);
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  return 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
}

export function buckets(range: DateRange, granularity: Granularity, coveredDays: readonly string[] = []): Bucket[] {
  const covered = new Set(coveredDays);
  const out: Bucket[] = [];
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) {
    const last = out.at(-1);
    const monday = (parseIso(day).getUTCDay() + 6) % 7 === 0;
    if (granularity === "week" && last && !monday) {
      last.to = day;
      last.covered ||= covered.has(day);
    } else {
      out.push({ from: day, to: day, week: granularity === "week" ? isoWeek(day) : null, covered: covered.has(day) });
    }
  }
  return out;
}

/** The same data over a shorter period: its sales and its covered days only. */
export function within(data: SalesData, range: DateRange): SalesData {
  const inside = (day: string) => day >= range.from && day <= range.to;
  return { ...data, range, sales: data.sales.filter((s) => inside(s.day)), coveredDays: data.coveredDays.filter(inside) };
}

/** The same data for one agency only (its sales, whoever made them); null keeps every agency. */
export function forAgency(data: SalesData, agencyId: number | null): SalesData {
  if (agencyId == null) return data;
  return { ...data, agencies: data.agencies.filter((a) => a.id === agencyId), sales: data.sales.filter((s) => s.agencyId === agencyId) };
}

/**
 * Sales per day or week, one row per agency or per type de forfait; `typeId`
 * keeps one type. Rows follow the order of the agencies / types.
 */
export function overTime(data: SalesData, granularity: Granularity, by: "agency" | "type", typeId: number | null = null): TimeSeries {
  const list = buckets(data.range, granularity, data.coveredDays);
  const index = new Map<string, number>();
  list.forEach((b, i) => {
    for (let day = b.from; day <= b.to; day = addDays(day, 1)) index.set(day, i);
  });
  const dimension = by === "agency" ? data.agencies : data.types;
  const rows = new Map(dimension.map((d) => [d.id, { id: d.id, name: d.name, counts: new Array<number>(list.length).fill(0), total: 0 }]));
  const totals = new Array<number>(list.length).fill(0);
  let total = 0;
  for (const sale of data.sales.filter(keep(typeId))) {
    const i = index.get(sale.day);
    const row = rows.get(by === "agency" ? sale.agencyId : sale.typeId);
    if (i === undefined || !row) continue;
    row.counts[i]++;
    row.total++;
    totals[i]++;
    total++;
  }
  return { buckets: list, rows: [...rows.values()], totals, total };
}

/** The same sales without some offers: their forfaits, their lines and their sales are left out. */
export function withoutTypes(data: SalesData, typeIds: ReadonlySet<number>): SalesData {
  if (typeIds.size === 0) return data;
  return {
    ...data,
    types: data.types.filter((t) => !typeIds.has(t.id)),
    plans: data.plans.filter((p) => !typeIds.has(p.typeId)),
    offers: data.offers.filter((o) => !typeIds.has(o.typeId)),
    sales: data.sales.filter((s) => !typeIds.has(s.typeId)),
  };
}
