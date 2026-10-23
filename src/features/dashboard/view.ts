/**
 * What the dashboard shows, derived from the month's sales and objectives:
 * figures, chart series, tables and their Excel export. Pure functions (no
 * database, no clock): the components only render the result.
 */
import { buckets, summarize, within, withoutTypes, type Breakdown, type Bucket, type DesignationCount, type Granularity, type SalesSummary, type TimeSeries } from "@/features/sales/pivot";
import type { SalesData } from "@/features/sales/queries";
import { isWorkingDay, type CalendarConfig } from "@/features/tracking/calendar";
import type { MeasureSet, TrackingReport } from "@/features/tracking/compute";
import { leadColumns, measureOf, reportColumns, type ReportColumn } from "@/features/tracking/export";
import { addDays, parseIso, type DateRange } from "@/lib/dates";
import type { ExcelRow } from "@/lib/excel";
import { formatDayShort, formatWeekdayLong } from "@/lib/format";
import { looseKey } from "@/lib/text";

// --- Offers ------------------------------------------------------------------

/**
 * Offers the forfaits list needs to recognise their orders, but that the
 * dashboard does not follow: neither shown nor counted there.
 */
const SIDE_OFFERS = ["Prépayé", "Service"];

/** Ids of the offers the dashboard leaves out. */
export function sideOfferIds(types: readonly { id: number; name: string }[]): Set<number> {
  const side = new Set(SIDE_OFFERS.map(looseKey));
  return new Set(types.filter((t) => side.has(looseKey(t.name))).map((t) => t.id));
}

// --- Dates -------------------------------------------------------------------

const monthShort = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "short" });

const dayOfMonth = (iso: string) => String(parseIso(iso).getUTCDate());

/** "5 → 9 oct.", "28 sept. → 4 oct.", or "9 oct." for a single day. */
export function formatSpan(from: string, to: string): string {
  if (from === to) return formatDayShort(to);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? dayOfMonth(from) : formatDayShort(from)} → ${formatDayShort(to)}`;
}

/** Working days of `range` before its last day for which no report was imported. */
export function daysWithoutReport(range: DateRange, coveredDays: readonly string[], calendar: CalendarConfig): string[] {
  const covered = new Set(coveredDays);
  const missing: string[] = [];
  for (let day = range.from; day < range.to; day = addDays(day, 1)) {
    if (isWorkingDay(day, calendar) && !covered.has(day)) missing.push(day);
  }
  return missing;
}

/** "3 jours sans rapport : 03, 05, 06 oct." for days of one month; the list stops after `max` days. */
export function missingDaysLabel(days: readonly string[], max = 6): string | null {
  if (days.length === 0) return null;
  const listed = days
    .slice(0, max)
    .map((day) => day.slice(8, 10))
    .join(", ");
  const more = days.length > max ? "…" : "";
  return `${days.length} jour${days.length > 1 ? "s" : ""} sans rapport : ${listed}${more} ${monthShort.format(parseIso(days[0]))}`;
}

function bucketLabels(bucket: Bucket): { tick: string; title: string } {
  if (bucket.week == null) return { tick: dayOfMonth(bucket.from), title: formatWeekdayLong(bucket.from) };
  const week = `S${bucket.week}`;
  return { tick: week, title: `${week} · ${formatSpan(bucket.from, bucket.to)}` };
}

// --- Figures -----------------------------------------------------------------

export interface MonthFigures {
  total: number;
  /** Last day covered by a report. */
  lastDay: { day: string; sales: number } | null;
  /** Week of that day, from its first day in the period. */
  week: { week: number; from: string; to: string; sales: number } | null;
  /** Days of the period with a report, and the sales per such day. */
  reportDays: number;
  dailyAverage: number | null;
}

/** The headline figures, from the same period seen by day and by week. */
export function monthFigures(daily: TimeSeries, weekly: TimeSeries): MonthFigures {
  const last = daily.buckets.findLastIndex((b) => b.covered);
  const day = last < 0 ? null : daily.buckets[last].from;
  const w = day == null ? -1 : weekly.buckets.findIndex((b) => b.from <= day && day <= b.to);
  const reportDays = daily.buckets.filter((b) => b.covered).length;
  return {
    total: daily.total,
    lastDay: day == null ? null : { day, sales: daily.totals[last] },
    week:
      day == null || w < 0
        ? null
        : { week: weekly.buckets[w].week ?? 0, from: weekly.buckets[w].from, to: day, sales: weekly.totals[w] },
    reportDays,
    dailyAverage: reportDays > 0 ? daily.total / reportDays : null,
  };
}

// --- Chart series ------------------------------------------------------------

/** The categorical colours, in their fixed order. */
const SERIES_COLORS = Array.from({ length: 8 }, (_, i) => `var(--chart-${i + 1})`);
const OTHERS_COLOR = "var(--chart-muted)";

export interface Slot {
  key: string;
  name: string;
  color: string;
}

/**
 * A colour for each item, by position in its list: an agency or an offer keeps
 * its colour whatever is filtered. Past the eight categorical colours, the
 * remaining items share one grey "Autres" slot instead of reusing a colour.
 */
export function colorSlots(items: readonly { id: number; name: string }[]): { slots: Slot[]; slotOf: number[] } {
  const own = Math.min(items.length, SERIES_COLORS.length);
  const slots: Slot[] = items.slice(0, own).map((item, i) => ({ key: `s${item.id}`, name: item.name, color: SERIES_COLORS[i] }));
  if (items.length > own) slots.push({ key: "others", name: "Autres", color: OTHERS_COLOR });
  return { slots, slotOf: items.map((_, i) => Math.min(i, own)) };
}

export interface EvolutionPoint {
  /** First day of the day or week. */
  key: string;
  /** Axis label: "9", "S41". */
  tick: string;
  /** "ven. 9 oct.", "S41 · 5 → 9 oct." */
  title: string;
  /** False when no report covers it: its zeros are missing data. */
  covered: boolean;
  /** One value per series. */
  values: number[];
  total: number;
}

export interface Evolution {
  series: Slot[];
  day: EvolutionPoint[];
  week: EvolutionPoint[];
}

function evolutionPoints(series: TimeSeries, slotOf: number[], slots: number): EvolutionPoint[] {
  return series.buckets.map((bucket, b) => {
    const values = new Array<number>(slots).fill(0);
    series.rows.forEach((row, r) => (values[slotOf[r]] += row.counts[b]));
    return { key: bucket.from, ...bucketLabels(bucket), covered: bucket.covered, values, total: series.totals[b] };
  });
}

/**
 * Ticks of a count axis from 0 to at least `max`: round steps (1, 2, 5, 10, 20, 50…),
 * never fractions, four intervals or fewer whenever the steps allow it.
 */
export function axisTicks(max: number): number[] {
  const rough = Math.max(max, 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power);
  const ticks: number[] = [];
  for (let value = 0; value < Math.max(max, 1) + step; value += step) ticks.push(value);
  return ticks;
}

/** Sales over time stacked by the rows of the series (the agencies), by day and by week. */
export function evolution(daily: TimeSeries, weekly: TimeSeries): Evolution {
  const { slots, slotOf } = colorSlots(daily.rows);
  return { series: slots, day: evolutionPoints(daily, slotOf, slots.length), week: evolutionPoints(weekly, slotOf, slots.length) };
}

export interface AgencyBar {
  key: string;
  name: string;
  total: number;
  /** Non-empty parts of the bar, in the order of the offers. */
  segments: { slot: number; value: number }[];
}

export interface AgencyBars {
  /** Every offer, so that `segments[].slot` can be looked up. */
  series: Slot[];
  /** Offers sold at least once. */
  legend: Slot[];
  /** Agencies, best first. */
  bars: AgencyBar[];
  max: number;
}

/** One bar per agency split by offer; a summary limited to one offer gives bars of one segment. */
export function agencyBars(summary: SalesSummary, types: readonly { id: number; name: string }[]): AgencyBars {
  const { slots, slotOf } = colorSlots(types);
  const bars = summary.agencies
    .map((agency): AgencyBar => {
      const values = new Array<number>(slots.length).fill(0);
      types.forEach((type, i) => (values[slotOf[i]] += agency.byType[type.id] ?? 0));
      return {
        key: String(agency.agencyId),
        name: agency.name,
        total: agency.total,
        segments: values.flatMap((value, slot) => (value > 0 ? [{ slot, value }] : [])),
      };
    })
    // Stable: agencies with the same total keep their alphabetical order.
    .sort((a, b) => b.total - a.total);
  const sold = new Set(bars.flatMap((bar) => bar.segments.map((s) => s.slot)));
  return { series: slots, legend: slots.filter((_, i) => sold.has(i)), bars, max: Math.max(0, ...bars.map((bar) => bar.total)) };
}

// --- Detail table ------------------------------------------------------------

/** The two columns PSP is shown in: its forfait 49, and every other forfait. */
const PSP_ENTRY = { id: -1, name: "PSP49" };
const PSP_ABOVE = { id: -2, name: "PSP 69+" };

/**
 * The sales as the detail table counts them: PSP split into PSP49 and PSP 69+
 * (both in its place among the offers), and only `typeId` when one offer is chosen.
 */
export function detailData(data: SalesData, typeId: number | null = null): SalesData {
  const kept = typeId == null ? data : withoutTypes(data, new Set(data.types.filter((t) => t.id !== typeId).map((t) => t.id)));
  const psp = kept.types.find((t) => looseKey(t.name) === "psp");
  if (!psp) return kept;
  const entry = new Set(kept.plans.filter((p) => p.typeId === psp.id && looseKey(p.name) === "49").map((p) => p.id));
  return {
    ...kept,
    types: kept.types.flatMap((t) => (t.id === psp.id ? [PSP_ENTRY, PSP_ABOVE] : [t])),
    sales: kept.sales.map((sale) =>
      sale.typeId === psp.id ? { ...sale, typeId: sale.planId != null && entry.has(sale.planId) ? PSP_ENTRY.id : PSP_ABOVE.id } : sale,
    ),
  };
}

export interface DetailColumn {
  key: string;
  /** Offer name. */
  label: string;
}

export interface DetailLine {
  key: string;
  name: string;
  counts: number[];
  total: number;
}

export interface DetailPerson extends DetailLine {
  /** Sold at the agency without being one of its users. */
  other: boolean;
}

export interface DetailAgency extends DetailLine {
  people: DetailPerson[];
}

export interface DetailView {
  columns: DetailColumn[];
  agencies: DetailAgency[];
  totals: number[];
  total: number;
  /** False when a single column would repeat the total. */
  withTotal: boolean;
}

const personKey = (sellerId: number | null) => (sellerId == null ? "unknown" : String(sellerId));

/** Agencies and their people by offer; with `typeId`, the summary's only offer. */
export function forfaitView(summary: SalesSummary, types: readonly { id: number; name: string }[], typeId: number | null = null): DetailView {
  const shown = typeId == null ? types : types.filter((t) => t.id === typeId);
  const counts = (byType: Record<number, number>) => shown.map((t) => byType[t.id] ?? 0);
  return {
    columns: shown.map((t) => ({ key: `t${t.id}`, label: t.name })),
    agencies: summary.agencies.map((agency) => ({
      key: String(agency.agencyId),
      name: agency.name,
      counts: counts(agency.byType),
      total: agency.total,
      people: agency.sellers.map((seller) => ({
        key: personKey(seller.sellerId),
        name: seller.name,
        other: !seller.attached && seller.sellerId != null,
        counts: counts(seller.byType),
        total: seller.total,
      })),
    })),
    totals: counts(summary.byType),
    total: summary.total,
    withTotal: shown.length !== 1,
  };
}

export interface DetailPeriod {
  /** First day of the day or of the week. */
  key: string;
  /** "ven. 9 oct.", "S41 · 5 → 9 oct." */
  label: string;
  /** Short form for a file or sheet name: "2026-10-09", "S41". */
  slug: string;
  view: DetailView;
}

/**
 * The same table for each day, or each week, of the period that has a report:
 * the agencies and their people by offer, over that day or week only.
 */
export function periodViews(data: SalesData, granularity: Granularity, typeId: number | null = null): DetailPeriod[] {
  return buckets(data.range, granularity, data.coveredDays)
    .filter((bucket) => bucket.covered)
    .map((bucket) => ({
      key: bucket.from,
      label: bucketLabels(bucket).title,
      slug: bucket.week == null ? bucket.from : `S${bucket.week}`,
      view: forfaitView(summarize(within(data, { from: bucket.from, to: bucket.to }), typeId), data.types, typeId),
    }));
}

/**
 * The table as a sheet. With the users: every agency unfolded, one bold line
 * per agency, one per person, and the total. Without: the agencies alone.
 */
export function detailRows(view: DetailView, withUsers = true): ExcelRow[] {
  const cells = (line: { counts: number[]; total: number }, bold: boolean): ExcelRow => [
    ...line.counts.map((n) => ({ value: n, bold })),
    ...(view.withTotal ? [{ value: line.total, bold: true }] : []),
  ];
  const headers = [...view.columns.map((c) => c.label), ...(view.withTotal ? ["Total"] : [])];
  if (!withUsers) {
    return [
      ["Agence", ...headers],
      ...view.agencies.map((agency): ExcelRow => [agency.name, ...cells(agency, false)]),
      [{ value: "Total", bold: true }, ...cells({ counts: view.totals, total: view.total }, true)],
    ];
  }
  const rows: ExcelRow[] = [["Agence", "Utilisateur", ...headers]];
  for (const agency of view.agencies) {
    rows.push([{ value: agency.name, bold: true }, null, ...cells(agency, true)]);
    for (const person of agency.people) {
      rows.push([agency.name, person.other ? `${person.name} (autre)` : person.name, ...cells(person, false)]);
    }
  }
  rows.push([{ value: "Total", bold: true }, null, ...cells({ counts: view.totals, total: view.total }, true)]);
  return rows;
}

// --- Breakdown by forfait ----------------------------------------------------

/** A donut reads at a glance with a handful of segments: the most sold get a colour, the rest share one. */
const SHARE_COLOURS = 5;

export interface ShareGroup {
  key: string;
  /** The forfait. */
  name: string;
  value: number;
  /** Index in `Shares.series`. */
  slot: number;
  /** Its désignations sold, most sold first. */
  lines: { key: string; name: string; value: number }[];
}

export interface ShareScope {
  /** "all", or the id of an agency. */
  key: string;
  name: string;
  total: number;
  /** Segments of the donut, in the order of the series. */
  segments: { slot: number; value: number }[];
  /** Every forfait sold, most sold first: the exact figures. */
  groups: ShareGroup[];
}

export interface Shares {
  /** The most sold forfaits, then « Autres » when there are more. */
  series: Slot[];
  /** All the agencies together, then each agency. */
  scopes: ShareScope[];
}

export const ALL_AGENCIES = "all";

/**
 * The sales by forfait of the whole perimeter and of each agency. Colours go
 * to the forfaits most sold over all the agencies, so that a forfait keeps its
 * colour whichever agency is looked at.
 */
export function shares(breakdown: Breakdown): Shares {
  const own = Math.min(breakdown.categories.length, SHARE_COLOURS);
  const series: Slot[] = breakdown.categories.slice(0, own).map((c, i) => ({ key: c.key, name: c.name, color: SERIES_COLORS[i] }));
  if (breakdown.categories.length > own) series.push({ key: "others", name: "Autres", color: OTHERS_COLOR });
  const slotOf = (index: number) => Math.min(index, own);
  const scope = (key: string, name: string, counts: number[], lines: number[][]): ShareScope => {
    const values = new Array<number>(series.length).fill(0);
    counts.forEach((n, i) => (values[slotOf(i)] += n));
    return {
      key,
      name,
      total: counts.reduce((sum, n) => sum + n, 0),
      segments: values.flatMap((value, slot) => (value > 0 ? [{ slot, value }] : [])),
      groups: breakdown.categories
        .map((category, i) => ({
          key: category.key,
          name: category.name,
          value: counts[i],
          slot: slotOf(i),
          // Stable sorts: what is sold as much keeps the order of the whole perimeter.
          lines: category.lines.map((line, l) => ({ key: line.key, name: line.name, value: lines[i][l] })).filter((line) => line.value > 0).sort((x, y) => y.value - x.value),
        }))
        .filter((group) => group.value > 0)
        .sort((x, y) => y.value - x.value),
    };
  };
  return {
    series,
    scopes: [
      scope(
        ALL_AGENCIES,
        "Toutes les agences",
        breakdown.categories.map((c) => c.total),
        breakdown.categories.map((c) => c.lines.map((l) => l.total)),
      ),
      ...breakdown.agencies.map((agency) => scope(String(agency.agencyId), agency.name, agency.counts, agency.lines)),
    ],
  };
}

/** Every désignation sold in each agency, as a sheet. */
export function designationRows(counts: readonly DesignationCount[]): ExcelRow[] {
  return [
    ["Agence", "Offre", "Forfait", "Désignation", "Ventes"],
    ...counts.map((c): ExcelRow => [c.agency, c.type, c.plan, c.designation, c.sales]),
  ];
}

// --- Objectives --------------------------------------------------------------

export interface ObjectiveCell {
  /** Null for an objective whose sales cannot be counted. */
  realised: number | null;
  objective: number | null;
  /** Month-end achievement at the current pace. */
  projectedRate: number | null;
}

export interface ObjectiveLine {
  key: string;
  name: string;
  /** One cell per column. */
  cells: (ObjectiveCell | null)[];
}

export interface ObjectivesView {
  /** Working days elapsed and in the month. */
  worked: number;
  workingDays: number;
  /**
   * Every objective of the month: `main` for those shown first, `counted` false
   * when no offer of the forfaits list lets count its sales.
   */
  columns: { key: string; name: string; main: boolean; counted: boolean }[];
  agencies: (ObjectiveLine & { members: ObjectiveLine[] })[];
  total: ObjectiveLine;
}

/** Puts the HOME total right after the last objective it adds up, instead of after every objective. */
function homeAfterItsMembers(columns: ReportColumn[], report: TrackingReport): ReportColumn[] {
  const home = columns.find((c) => c.id == null);
  const members = new Set(report.indicators.filter((i) => i.inHome).map((i) => i.id));
  const last = columns.findLastIndex((c) => c.id != null && members.has(c.id));
  if (!home || last < 0) return columns;
  const others = columns.filter((c) => c !== home);
  return [...others.slice(0, others.indexOf(columns[last]) + 1), home, ...others.slice(others.indexOf(columns[last]) + 1)];
}

/** The month against its objectives, per agency and per user of each; null when the month has none. */
export function objectivesView(report: TrackingReport): ObjectivesView | null {
  const lead = leadColumns(report);
  if (report.indicators.length === 0 || lead.length === 0 || report.coverage.withObjectives === 0) return null;
  const columnKey = (c: ReportColumn) => (c.id == null ? "home" : `i${c.id}`);
  const main = new Set(lead.map(columnKey));
  const columns = homeAfterItsMembers(reportColumns(report, { withObjectiveOnly: true }), report);
  const cells = (set: MeasureSet) =>
    columns.map((column: ReportColumn): ObjectiveCell | null => {
      const m = measureOf(set, column);
      if (!m) return null;
      // A blank objective and a 0 both mean there is none to compare with.
      const objective = m.objective != null && m.objective > 0 ? m.objective : null;
      return column.tracked ? { realised: m.realised, objective, projectedRate: m.projectedRate } : { realised: null, objective, projectedRate: null };
    });
  return {
    worked: report.progress.worked,
    workingDays: report.progress.total,
    columns: columns.map((c) => ({ key: columnKey(c), name: c.name, main: main.has(columnKey(c)), counted: c.tracked })),
    agencies: report.agencies.map((agency) => ({
      key: String(agency.agencyId),
      name: agency.name,
      cells: cells(agency),
      members: agency.sellers.filter((s) => s.kind === "member").map((s) => ({ key: String(s.sellerId), name: s.name, cells: cells(s) })),
    })),
    total: { key: "total", name: "Total", cells: cells(report.total) },
  };
}

/**
 * The objectives table as a sheet: for each objective its sales, its objective
 * and the projected rate, one bold line per agency, one per user, and the total.
 * `all` false keeps the main objectives only, like the table on screen;
 * `withUsers` false keeps the agencies alone.
 */
export function objectiveRows(view: ObjectivesView, all: boolean, withUsers = true): ExcelRow[] {
  const shown = view.columns.flatMap((column, i) => (all || column.main ? [{ column, i }] : []));
  const cells = (line: ObjectiveLine, bold: boolean): ExcelRow =>
    shown.flatMap(({ i }) => {
      const cell = line.cells[i];
      return [
        { value: cell?.realised, bold },
        { value: cell?.objective == null ? null : Math.round(cell.objective * 100) / 100, bold },
        { value: cell?.projectedRate, bold, format: "0%" },
      ];
    });
  const headers = shown.flatMap(({ column }) => [`${column.name} réalisé`, `${column.name} objectif`, `${column.name} TRO prévu`]);
  if (!withUsers) {
    return [
      ["Agence", ...headers],
      ...view.agencies.map((agency): ExcelRow => [agency.name, ...cells(agency, false)]),
      [{ value: "Total", bold: true }, ...cells(view.total, true)],
    ];
  }
  const rows: ExcelRow[] = [["Agence", "Utilisateur", ...headers]];
  for (const agency of view.agencies) {
    rows.push([{ value: agency.name, bold: true }, null, ...cells(agency, true)]);
    for (const member of agency.members) rows.push([agency.name, member.name, ...cells(member, false)]);
  }
  rows.push([{ value: "Total", bold: true }, null, ...cells(view.total, true)]);
  return rows;
}
