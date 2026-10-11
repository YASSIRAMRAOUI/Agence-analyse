/**
 * Monthly follow-up of objectives ("Suivi" in the Excel workbook), computed
 * from the month's orders. Pure functions: no database, no clock.
 *
 * Attribution follows the workbook:
 * - an agency's sales are the orders made at its point of sale, whoever sold;
 * - a seller's sales are all their orders, wherever they were made;
 * - an agency's objective is the sum of its sellers' objectives.
 */
import { addDays } from "@/lib/dates";
import { isWorkingDay, type CalendarConfig, type MonthProgress } from "./calendar";
import { compileRule, type IndicatorRule } from "./rules";

export interface OrderFact {
  agencyId: number | null;
  sellerId: number | null;
  /** ISO date of the order. */
  day: string;
  orderType: string | null;
  migrationType: string | null;
  /** « Offre » as printed in the report. */
  offer: string | null;
  productTypeId: number | null;
  planId: number | null;
}

export interface IndicatorDef {
  id: number;
  name: string;
  rule: IndicatorRule | null;
  derivedFromId: number | null;
  derivedPercent: number | null;
  isMain: boolean;
  inHome: boolean;
  sortOrder: number;
}

export interface ObjectiveRow {
  /** Row id: the oldest row of a seller decides their agency for the month. */
  id?: number;
  sellerId: number;
  indicatorId: number;
  agencyId: number | null;
  value: number;
}

export interface TrackingInput {
  progress: MonthProgress;
  calendar: CalendarConfig;
  indicators: IndicatorDef[];
  /** Agencies of the perimeter; an agency no longer followed (`isActive` false) raises no alert. */
  agencies: { id: number; code: string | null; name: string; isActive?: boolean }[];
  /** Every seller attached to those agencies or who sold there. */
  sellers: { id: number; name: string; agencyId: number | null; isActive: boolean }[];
  /** Objectives of the month. */
  objectives: ObjectiveRow[];
  /** Orders of the month up to `progress.asOf`: those of the agencies and those of their sellers. */
  facts: OrderFact[];
  /** Days of the month for which a report was imported; every day when absent. */
  coveredDays?: ReadonlySet<string>;
  productTypes: { id: number; name: string; sortOrder: number }[];
  plans: { id: number; productTypeId: number; name: string; sortOrder: number }[];
}

export interface Measure {
  objective: number | null;
  realised: number;
  /** realised / objective ("TRO"). */
  rate: number | null;
  /** Month-end volume at the current pace ("Atterrissage"). */
  landing: number | null;
  /** landing / objective ("TRO prévu"). */
  projectedRate: number | null;
  /** Sales still needed per remaining working day ("RAF journalier"); zero or less once the objective is reached. */
  dailyRequired: number | null;
}

/** Measures by indicator id, plus the "HOME" total. */
export interface MeasureSet {
  byIndicator: Record<number, Measure>;
  home: Measure | null;
}

export type SellerRowKind =
  /** Seller of the agency: personal figures (all their sales) against their objective. */
  | "member"
  /** Seller of another agency who sold here: sales made at this agency only. */
  | "visitor"
  /** Seller attached to no agency (or unknown): sales made at this agency only. */
  | "unassigned";

export interface SellerRow extends MeasureSet {
  sellerId: number | null;
  name: string;
  kind: SellerRowKind;
  /** For visitors: the agency they belong to. */
  homeAgencyName: string | null;
  /** For members: sales made at another agency, by indicator id (already included in their figures). */
  elsewhere: Record<number, number>;
}

export interface AgencyRow extends MeasureSet {
  agencyId: number;
  code: string | null;
  name: string;
  sellers: SellerRow[];
}

export interface DailyPoint {
  day: string;
  working: boolean;
  /** False when no report was imported for the day: its zeros are missing data, not a day without sales. */
  covered: boolean;
  /** Sales of the day at the perimeter's agencies, by indicator id. */
  counts: Record<number, number>;
  home: number;
}

export interface MixRow {
  counts: number[];
  total: number;
}

export interface MixTable {
  indicatorId: number;
  /** Plans sold at least once, in catalogue order; `planId` null = offers without plan. */
  columns: { planId: number | null; label: string }[];
  agencies: (MixRow & { agencyId: number; name: string; sellers: (MixRow & { sellerId: number | null; name: string })[] })[];
  totals: MixRow;
}

export interface TrackingReport {
  progress: MonthProgress;
  indicators: { id: number; name: string; tracked: boolean; isMain: boolean; inHome: boolean }[];
  /** True when at least one tracked indicator feeds the HOME total. */
  hasHome: boolean;
  /**
   * The perimeter. Its volumes (realised, landing) cover every agency; its rates and sales needed per
   * day only compare the agencies that have objectives this month, so that agencies without any (another
   * supervisor's, in the "all agencies" perimeter) do not inflate them. When every agency has objectives,
   * it is the plain ratio of sums of the workbook's total line.
   */
  total: MeasureSet;
  /** Agencies of the perimeter, and how many of them have objectives this month (the ones the total compares). */
  coverage: { agencies: number; withObjectives: number };
  agencies: AgencyRow[];
  /** Every day of the month, with whether it is worked. */
  days: { day: string; working: boolean }[];
  /** Sales per day, from the first day of the month to `progress.asOf`. */
  daily: DailyPoint[];
  /** One table per tracked indicator. */
  mix: MixTable[];
  orders: {
    /** Orders of the month at the perimeter's agencies. */
    total: number;
    /** Among them, orders counted by at least one indicator. */
    counted: number;
    /** Among the others, orders whose offer belongs to no product family. */
    unclassified: number;
  };
  issues: {
    /** Working days up to `progress.asOf` without any imported report: the figures miss their sales. */
    uncoveredDays: string[];
    unclassifiedOffers: { offer: string | null; orders: number }[];
    unassignedSellers: { sellerId: number | null; name: string; orders: number }[];
    sellersWithoutObjective: { sellerId: number; name: string; agencyName: string }[];
    agenciesWithoutSeller: { agencyId: number; name: string }[];
  };
}

export const UNKNOWN_SELLER = "Vendeur non renseigné";
export const NO_PLAN = "Sans forfait";

const HOME = "home";
/** Counter of the orders counted by at least one indicator. */
const ANY = "any";
type CountKey = number | typeof HOME | typeof ANY;
type Counts = Map<CountKey, number>;

function bump<K>(map: Map<K, number>, key: K, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

function nested<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (value === undefined) map.set(key, (value = create()));
  return value;
}

/** An objective sales can be compared to: a blank cell and a 0 both mean there is none. */
export function hasObjective(objective: number | null | undefined): objective is number {
  return objective != null && objective > 0;
}

export function measure(objective: number | null, realised: number, progress: MonthProgress): Measure {
  const compared = hasObjective(objective);
  const started = progress.worked > 0;
  return {
    objective,
    realised,
    rate: compared ? realised / objective : null,
    // One division each: a seller exactly on pace must read 100 %, not 99.99… %.
    landing: started ? (realised * progress.total) / progress.worked : null,
    projectedRate: compared && started ? (realised * progress.total) / (progress.worked * objective) : null,
    dailyRequired: compared && progress.remaining > 0 ? (objective - realised) / progress.remaining : null,
  };
}

/**
 * Agency of each seller for the month: the one their objectives were given
 * for. Rows normally agree; if they do not, the oldest row decides, whatever
 * the order the rows come in.
 */
export function monthAgencyBySeller(rows: readonly { id?: number; sellerId: number; agencyId: number | null }[]): Map<number, number> {
  const agencies = new Map<number, number>();
  for (const row of [...rows].sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
    if (row.agencyId != null && !agencies.has(row.sellerId)) agencies.set(row.sellerId, row.agencyId);
  }
  return agencies;
}

export function computeTracking(input: TrackingInput): TrackingReport {
  const { progress } = input;
  const indicators = [...input.indicators].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "fr"));
  const tracked = indicators.flatMap((i) => (i.rule ? [{ id: i.id, inHome: i.inHome, matches: compileRule(i.rule) }] : []));
  // An indicator without counting rule has no sales to add to HOME: its objective must not inflate it.
  const homeIds = tracked.filter((t) => t.inHome).map((t) => t.id);
  const hasHome = homeIds.length > 0;
  const scope = new Set(input.agencies.map((a) => a.id));
  const agencyNames = new Map(input.agencies.map((a) => [a.id, a.name]));
  const sellerById = new Map(input.sellers.map((s) => [s.id, s]));

  // --- Objectives -----------------------------------------------------------
  const stored = new Map<number, Map<number, number>>(); // seller → indicator → value
  for (const o of input.objectives) nested(stored, o.sellerId, () => new Map()).set(o.indicatorId, o.value);
  const monthAgency = monthAgencyBySeller(input.objectives);
  const objectiveOf = (sellerId: number, indicator: IndicatorDef): number | null => {
    const own = stored.get(sellerId);
    if (indicator.derivedFromId != null && indicator.derivedPercent != null) {
      const base = own?.get(indicator.derivedFromId);
      return base == null ? null : (base * indicator.derivedPercent) / 100;
    }
    return own?.get(indicator.id) ?? null;
  };
  const agencyOf = (sellerId: number) => monthAgency.get(sellerId) ?? sellerById.get(sellerId)?.agencyId ?? null;

  // --- Sales ----------------------------------------------------------------
  const matchCache = new Map<string, CountKey[]>();
  const keysOf = (f: OrderFact): CountKey[] => {
    const signature = `${f.productTypeId}|${f.planId}|${f.orderType}|${f.migrationType}`;
    let keys = matchCache.get(signature);
    if (!keys) {
      const hits = tracked.filter((t) => t.matches(f));
      keys = hits.map((t) => t.id);
      if (hits.some((t) => t.inHome)) keys.push(HOME);
      if (hits.length > 0) keys.push(ANY);
      matchCache.set(signature, keys);
    }
    return keys;
  };

  const byAgency = new Map<number, Counts>();
  const bySeller = new Map<number, Counts>(); // personal: every agency
  const byPair = new Map<number, Map<number | null, Counts>>(); // agency → seller → sales made there
  const byDay = new Map<string, Counts>();
  const mixCounts = new Map<number, Map<number, Map<number | null, Map<number | null, number>>>>(); // indicator → agency → seller → plan
  const unclassified = new Map<string | null, number>();
  let orders = 0;
  let counted = 0;
  let unclassifiedOrders = 0;

  for (const fact of input.facts) {
    const inScope = fact.agencyId != null && scope.has(fact.agencyId);
    if (inScope) {
      orders++;
      if (fact.productTypeId == null) {
        unclassifiedOrders++;
        bump(unclassified, fact.offer);
      }
    }
    const keys = keysOf(fact);
    if (keys.length === 0) continue;
    if (fact.sellerId != null) {
      const counts = nested(bySeller, fact.sellerId, () => new Map());
      for (const key of keys) bump(counts, key);
    }
    if (!inScope) continue;
    counted++;
    const agencyCounts = nested(byAgency, fact.agencyId!, () => new Map());
    const pairCounts = nested(nested(byPair, fact.agencyId!, () => new Map()), fact.sellerId, () => new Map());
    const dayCounts = nested(byDay, fact.day, () => new Map());
    for (const key of keys) {
      bump(agencyCounts, key);
      bump(pairCounts, key);
      bump(dayCounts, key);
      if (typeof key === "number") {
        const plans = nested(
          nested(nested(mixCounts, key, () => new Map()), fact.agencyId!, () => new Map()),
          fact.sellerId,
          () => new Map(),
        );
        bump(plans, fact.planId);
      }
    }
  }

  // --- Rows -----------------------------------------------------------------
  const measures = (objective: (indicator: IndicatorDef) => number | null, counts: Counts | undefined): MeasureSet => {
    const byIndicator: Record<number, Measure> = {};
    for (const indicator of indicators) {
      byIndicator[indicator.id] = measure(objective(indicator), counts?.get(indicator.id) ?? 0, progress);
    }
    let home: Measure | null = null;
    if (hasHome) {
      const parts = homeIds.map((id) => byIndicator[id].objective).filter((v): v is number => v != null);
      home = measure(parts.length > 0 ? sum(parts) : null, counts?.get(HOME) ?? 0, progress);
    }
    return { byIndicator, home };
  };
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "fr");

  const membersOf = new Map<number, number[]>();
  for (const seller of input.sellers) {
    const agencyId = agencyOf(seller.id);
    if (agencyId == null || !scope.has(agencyId)) continue;
    if (seller.isActive || stored.has(seller.id) || bySeller.has(seller.id)) {
      nested(membersOf, agencyId, () => []).push(seller.id);
    }
  }

  const covered = input.coveredDays;
  const anyObjective = input.objectives.length > 0;
  const issues: TrackingReport["issues"] = {
    uncoveredDays: [],
    unclassifiedOffers: [...unclassified].map(([offer, n]) => ({ offer, orders: n })).sort((a, b) => b.orders - a.orders),
    unassignedSellers: [],
    sellersWithoutObjective: [],
    agenciesWithoutSeller: [],
  };
  const unassigned = new Map<number | null, { name: string; orders: number }>();

  const agencies: AgencyRow[] = [...input.agencies].sort(byName).map((agency) => {
    const followed = agency.isActive ?? true;
    const memberIds = membersOf.get(agency.id) ?? [];
    const pairs = byPair.get(agency.id);
    const members: SellerRow[] = memberIds.map((sellerId) => {
      const seller = sellerById.get(sellerId)!;
      const personal = bySeller.get(sellerId);
      const here = pairs?.get(sellerId);
      const elsewhere: Record<number, number> = {};
      for (const indicator of indicators) {
        const away = (personal?.get(indicator.id) ?? 0) - (here?.get(indicator.id) ?? 0);
        if (away > 0) elsewhere[indicator.id] = away;
      }
      if (followed && anyObjective && seller.isActive && !stored.has(sellerId)) {
        issues.sellersWithoutObjective.push({ sellerId, name: seller.name, agencyName: agency.name });
      }
      return {
        sellerId,
        name: seller.name,
        kind: "member",
        homeAgencyName: null,
        elsewhere,
        ...measures((indicator) => objectiveOf(sellerId, indicator), personal),
      };
    });
    if (followed && memberIds.length === 0) issues.agenciesWithoutSeller.push({ agencyId: agency.id, name: agency.name });

    const memberSet = new Set<number | null>(memberIds);
    const others: SellerRow[] = [...(pairs ?? [])]
      .filter(([sellerId]) => !memberSet.has(sellerId))
      .map(([sellerId, counts]) => {
        const seller = sellerId == null ? null : sellerById.get(sellerId);
        const home = sellerId == null ? null : agencyOf(sellerId);
        const name = seller?.name ?? UNKNOWN_SELLER;
        const kind: SellerRowKind = home == null ? "unassigned" : "visitor";
        if (kind === "unassigned") nested(unassigned, sellerId, () => ({ name, orders: 0 })).orders += counts.get(ANY) ?? 0;
        return {
          sellerId,
          name,
          kind,
          homeAgencyName: home == null ? null : (agencyNames.get(home) ?? null),
          elsewhere: {},
          ...measures(() => null, counts),
        };
      });

    const agencyObjective = (indicator: IndicatorDef) => {
      const values = members.map((m) => m.byIndicator[indicator.id].objective).filter((v): v is number => v != null);
      return values.length > 0 ? sum(values) : null;
    };
    return {
      agencyId: agency.id,
      code: agency.code,
      name: agency.name,
      sellers: [...members.sort(byName), ...others.sort(byName)],
      ...measures(agencyObjective, byAgency.get(agency.id)),
    };
  });
  issues.unassignedSellers = [...unassigned].map(([sellerId, v]) => ({ sellerId, ...v })).sort((a, b) => b.orders - a.orders);

  // Ratio of sums, like the workbook's total line. An agency without any objective this month (another
  // supervisor's, in the "all agencies" perimeter) adds to the volumes but is left out of what is compared
  // to objectives; for the others, an indicator without objective counts as 0, like a blank cell in a sum.
  const comparedAgencies = agencies.filter((a) => Object.values(a.byIndicator).some((m) => hasObjective(m.objective)));
  const totalOf = (pick: (set: MeasureSet) => Measure | null): Measure | null => {
    const parts = agencies.flatMap((a) => pick(a) ?? []);
    if (parts.length === 0) return null;
    const all = measure(null, sum(parts.map((m) => m.realised)), progress);
    const compared = comparedAgencies.flatMap((a) => pick(a) ?? []);
    const objectives = compared.flatMap((m) => m.objective ?? []);
    if (objectives.length === 0) return all;
    const against = measure(sum(objectives), sum(compared.map((m) => m.realised)), progress);
    return { ...against, realised: all.realised, landing: all.landing };
  };
  const total: MeasureSet = {
    byIndicator: Object.fromEntries(
      indicators.map((i) => [i.id, totalOf((set) => set.byIndicator[i.id]) ?? measure(null, 0, progress)]),
    ),
    home: hasHome ? (totalOf((set) => set.home) ?? measure(null, 0, progress)) : null,
  };
  const coverage = { agencies: agencies.length, withObjectives: comparedAgencies.length };

  // --- Daily series ---------------------------------------------------------
  const days: TrackingReport["days"] = [];
  for (let day = progress.start; day <= progress.end; day = addDays(day, 1)) {
    days.push({ day, working: isWorkingDay(day, input.calendar) });
  }
  const daily: DailyPoint[] = [];
  if (progress.asOf) {
    for (const { day, working } of days) {
      if (day > progress.asOf) break;
      const counts = byDay.get(day);
      const isCovered = covered ? covered.has(day) : true;
      if (working && !isCovered) issues.uncoveredDays.push(day);
      daily.push({
        day,
        working,
        covered: isCovered,
        counts: Object.fromEntries(indicators.map((i) => [i.id, counts?.get(i.id) ?? 0])),
        home: counts?.get(HOME) ?? 0,
      });
    }
  }

  // --- Mix by plan ----------------------------------------------------------
  const typeById = new Map(input.productTypes.map((t) => [t.id, t]));
  const planById = new Map(input.plans.map((p) => [p.id, p]));
  const mix: MixTable[] = tracked.map(({ id }) => {
    const perAgency = mixCounts.get(id) ?? new Map<number, Map<number | null, Map<number | null, number>>>();
    // Offers without plan, and plans deleted since, share the "no plan" column.
    const columnId = (planId: number | null) => (planId != null && planById.has(planId) ? planId : null);
    const sold = new Set<number | null>();
    for (const sellers of perAgency.values()) for (const plans of sellers.values()) for (const planId of plans.keys()) sold.add(columnId(planId));
    const soldPlans = [...sold].flatMap((planId) => (planId == null ? [] : [planById.get(planId)!]));
    // The same plan name can exist in two families ("349" for IDAR and for 5G): name the family then.
    const severalTypes = new Set(soldPlans.map((p) => p.productTypeId)).size > 1;
    const label = (planId: number | null) => {
      if (planId == null) return NO_PLAN;
      const plan = planById.get(planId)!;
      return severalTypes ? `${typeById.get(plan.productTypeId)?.name ?? "?"} · ${plan.name}` : plan.name;
    };
    const columns: MixTable["columns"] = [...sold]
      .sort((a, b) => {
        if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
        const [x, y] = [planById.get(a)!, planById.get(b)!];
        return (
          (typeById.get(x.productTypeId)?.sortOrder ?? 0) - (typeById.get(y.productTypeId)?.sortOrder ?? 0) ||
          x.sortOrder - y.sortOrder ||
          x.name.localeCompare(y.name, "fr", { numeric: true })
        );
      })
      .map((planId) => ({ planId, label: label(planId) }));
    const position = new Map(columns.map((c, i) => [c.planId, i]));
    const empty = (): MixRow => ({ counts: new Array<number>(columns.length).fill(0), total: 0 });
    const row = (plans: Iterable<[number | null, number]>): MixRow => {
      const r = empty();
      for (const [planId, n] of plans) {
        r.counts[position.get(columnId(planId))!] += n;
        r.total += n;
      }
      return r;
    };
    const add = (into: MixRow, from: MixRow) => {
      from.counts.forEach((n, i) => (into.counts[i] += n));
      into.total += from.total;
    };
    const totals = empty();
    const rows = agencies.flatMap((agency) => {
      const sellers = perAgency.get(agency.agencyId);
      if (!sellers) return [];
      const agencyRow = empty();
      const sellerRows = [...sellers]
        .map(([sellerId, plans]) => {
          const r = row(plans);
          add(agencyRow, r);
          return { sellerId, name: sellerId == null ? UNKNOWN_SELLER : (sellerById.get(sellerId)?.name ?? UNKNOWN_SELLER), ...r };
        })
        .sort(byName);
      add(totals, agencyRow);
      return [{ agencyId: agency.agencyId, name: agency.name, sellers: sellerRows, ...agencyRow }];
    });
    return { indicatorId: id, columns, agencies: rows, totals };
  });

  return {
    progress,
    indicators: indicators.map((i) => ({ id: i.id, name: i.name, tracked: i.rule != null, isMain: i.isMain, inHome: i.inHome })),
    hasHome,
    total,
    coverage,
    agencies,
    days,
    daily,
    mix,
    orders: { total: orders, counted, unclassified: unclassifiedOrders },
    issues,
  };
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
