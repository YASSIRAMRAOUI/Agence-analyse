/**
 * Views of the sales of a period: per agency and user, and over time (by day
 * or by week). Pure functions over `SalesData`.
 */
import { addDays, parseIso, type DateRange } from "@/lib/dates";
import { normalizeLabel } from "@/lib/text";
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

export interface TimeRow {
  counts: number[];
  total: number;
}

export interface TimeTable {
  buckets: Bucket[];
  /** One line per agency, with the people who sold there: its users first (listed even without a sale). */
  agencies: (TimeRow & { agencyId: number; name: string; sellers: (TimeRow & { sellerId: number | null; name: string; attached: boolean })[] })[];
  totals: number[];
  total: number;
}

/** Sales per day or week of each agency and, inside it, of each seller; `typeId` keeps one type de forfait. */
export function timeTable(data: SalesData, granularity: Granularity, typeId: number | null = null): TimeTable {
  const list = buckets(data.range, granularity, data.coveredDays);
  const bucketOf = new Map<string, number>();
  list.forEach((b, i) => {
    for (let day = b.from; day <= b.to; day = addDays(day, 1)) bucketOf.set(day, i);
  });
  const empty = (): TimeRow => ({ counts: new Array<number>(list.length).fill(0), total: 0 });
  const sellerById = new Map(data.sellers.map((s) => [s.id, s]));
  const table: TimeTable = { buckets: list, agencies: [], totals: empty().counts, total: 0 };
  const byAgency = new Map<number, TimeTable["agencies"][number]>();
  const rows = new Map<string, TimeTable["agencies"][number]["sellers"][number]>();
  const row = (agency: TimeTable["agencies"][number], sellerId: number | null) => {
    const key = `${agency.agencyId}:${sellerId}`;
    let seller = rows.get(key);
    if (!seller) {
      const known = sellerId == null ? undefined : sellerById.get(sellerId);
      seller = { sellerId, name: known?.name ?? UNKNOWN_SELLER, attached: known?.agencyId === agency.agencyId, ...empty() };
      rows.set(key, seller);
      agency.sellers.push(seller);
    }
    return seller;
  };
  for (const a of data.agencies) {
    const agency = { agencyId: a.id, name: a.name, sellers: [], ...empty() };
    byAgency.set(a.id, agency);
    table.agencies.push(agency);
    for (const s of data.sellers) if (s.isActive && s.agencyId === a.id) row(agency, s.id);
  }
  for (const sale of data.sales.filter(keep(typeId))) {
    const i = bucketOf.get(sale.day);
    const agency = byAgency.get(sale.agencyId);
    if (i === undefined || !agency) continue;
    for (const target of [agency, row(agency, sale.sellerId)]) {
      target.counts[i]++;
      target.total++;
    }
    table.totals[i]++;
    table.total++;
  }
  for (const agency of table.agencies) {
    agency.sellers.sort((a, b) => Number(b.attached) - Number(a.attached) || b.total - a.total || a.name.localeCompare(b.name, "fr"));
  }
  return table;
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

export interface Breakdown {
  /** The forfaits sold in the period, most sold first, each with its désignations (most sold first). */
  categories: { key: string; name: string; total: number; lines: { key: string; name: string; total: number }[] }[];
  /** One entry per agency, in their order: `counts[c]` and `lines[c][l]` follow `categories` and their lines. */
  agencies: { agencyId: number; name: string; total: number; counts: number[]; lines: number[][] }[];
}

/** Sales of each agency by forfait and, inside each forfait, by désignation; `typeId` keeps one offer. */
export function breakdown(data: SalesData, typeId: number | null = null): Breakdown {
  const typeName = new Map(data.types.map((t) => [t.id, t.name]));
  const planName = new Map(data.plans.map((p) => [p.id, p.name]));
  const designation = new Map(data.offers.map((o) => [o.id, o.designation]));
  const forfait = (sale: Sale): { key: string; name: string } => {
    const type = typeName.get(sale.typeId) ?? "";
    if (sale.planId == null) return { key: `t${sale.typeId}`, name: typeId == null ? type : "Sans forfait" };
    const plan = planName.get(sale.planId) ?? "";
    // Among several offers a forfait is named with its own ("PSP 49"), unless its name already says it ("IDAR 199").
    const named = typeId != null || normalizeLabel(plan).includes(normalizeLabel(type));
    return { key: `p${sale.planId}`, name: named ? plan : `${type} ${plan}` };
  };

  interface Counted {
    key: string;
    name: string;
    total: number;
    byAgency: Map<number, number>;
  }
  const count = <T extends Counted>(map: Map<string, T>, key: string, create: () => T, agencyId: number): T => {
    let entry = map.get(key);
    if (!entry) map.set(key, (entry = create()));
    entry.total++;
    entry.byAgency.set(agencyId, (entry.byAgency.get(agencyId) ?? 0) + 1);
    return entry;
  };
  const followed = new Set(data.agencies.map((a) => a.id));
  const forfaits = new Map<string, Counted & { lines: Map<string, Counted> }>();
  for (const sale of data.sales.filter(keep(typeId))) {
    if (!followed.has(sale.agencyId)) continue;
    const { key, name } = forfait(sale);
    const group = count(forfaits, key, () => ({ key, name, total: 0, byAgency: new Map(), lines: new Map() }), sale.agencyId);
    const line = `o${sale.offerId}`;
    count(group.lines, line, () => ({ key: line, name: designation.get(sale.offerId) ?? "", total: 0, byAgency: new Map() }), sale.agencyId);
  }
  const mostSold = (x: Counted, y: Counted) => y.total - x.total || x.name.localeCompare(y.name, "fr", { numeric: true });
  const groups = [...forfaits.values()].sort(mostSold).map((group) => ({ ...group, lines: [...group.lines.values()].sort(mostSold) }));
  return {
    categories: groups.map((g) => ({ key: g.key, name: g.name, total: g.total, lines: g.lines.map((l) => ({ key: l.key, name: l.name, total: l.total })) })),
    agencies: data.agencies.map((agency) => {
      const counts = groups.map((g) => g.byAgency.get(agency.id) ?? 0);
      return {
        agencyId: agency.id,
        name: agency.name,
        total: counts.reduce((sum, n) => sum + n, 0),
        counts,
        lines: groups.map((g) => g.lines.map((l) => l.byAgency.get(agency.id) ?? 0)),
      };
    }),
  };
}

export interface DesignationCount {
  agency: string;
  /** Offer (PSP, FTTH…), forfait and désignation of the line sold. */
  type: string;
  plan: string | null;
  designation: string;
  sales: number;
}

/** Every désignation sold in each agency, with its offer and its forfait: the exact figures behind a breakdown. */
export function designationCounts(data: SalesData, typeId: number | null = null): DesignationCount[] {
  const typeAt = new Map(data.types.map((t, i) => [t.id, { name: t.name, position: i }]));
  const planAt = new Map(data.plans.map((p, i) => [p.id, { name: p.name, position: i }]));
  const lines = new Map(data.offers.map((o) => [o.id, o]));
  const agencyAt = new Map(data.agencies.map((a, i) => [a.id, { name: a.name, position: i }]));
  const counts = new Map<string, { agencyId: number; offerId: number; sales: number }>();
  for (const sale of data.sales.filter(keep(typeId))) {
    if (!agencyAt.has(sale.agencyId)) continue;
    const key = `${sale.agencyId}:${sale.offerId}`;
    const known = counts.get(key);
    if (known) known.sales++;
    else counts.set(key, { agencyId: sale.agencyId, offerId: sale.offerId, sales: 1 });
  }
  return [...counts.values()]
    .map(({ agencyId, offerId, sales }) => {
      const line = lines.get(offerId);
      const type = line ? typeAt.get(line.typeId) : undefined;
      const plan = line?.planId != null ? planAt.get(line.planId) : undefined;
      return {
        row: { agency: agencyAt.get(agencyId)!.name, type: type?.name ?? "", plan: plan?.name ?? null, designation: line?.designation ?? "", sales },
        order: [agencyAt.get(agencyId)!.position, type?.position ?? 0, plan?.position ?? Number.MAX_SAFE_INTEGER],
      };
    })
    .sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2] || b.row.sales - a.row.sales || a.row.designation.localeCompare(b.row.designation, "fr"))
    .map((entry) => entry.row);
}
