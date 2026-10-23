import { describe, expect, it } from "vitest";
import { overTime, summarize, UNKNOWN_SELLER, type Breakdown, type TimeSeries } from "@/features/sales/pivot";
import type { Sale, SalesData } from "@/features/sales/queries";
import { monthProgress, WORKING_CALENDAR } from "@/features/tracking/calendar";
import { computeTracking, type IndicatorDef, type OrderFact, type TrackingInput } from "@/features/tracking/compute";
import type { ExcelRow } from "@/lib/excel";
import {
  agencyBars,
  axisTicks,
  colorSlots,
  daysWithoutReport,
  detailData,
  designationRows,
  detailRows,
  evolution,
  forfaitView,
  formatSpan,
  missingDaysLabel,
  monthFigures,
  ALL_AGENCIES,
  objectiveRows,
  objectivesView,
  periodViews,
  shares,
  sideOfferIds,
} from "./view";

const [NORD, SUD] = [1, 2];
const [PSP, FTTH] = [10, 20];
const [SARA, OMAR, LINA] = [1, 2, 3];

function sales(n: number, sale: Partial<Sale>): Sale[] {
  return Array.from({ length: n }, () => ({ day: "2026-10-01", agencyId: NORD, sellerId: SARA, typeId: PSP, planId: null, offerId: 0, ...sale }));
}

// October 2026 up to Friday the 9th; the 3rd, 4th (a Sunday), 7th and 8th have no report.
const data: SalesData = {
  range: { from: "2026-10-01", to: "2026-10-09" },
  agencies: [
    { id: NORD, code: "N1", name: "NORD" },
    { id: SUD, code: "S1", name: "SUD" },
  ],
  types: [
    { id: PSP, name: "PSP" },
    { id: FTTH, name: "FTTH" },
  ],
  plans: [],
  offers: [],
  sellers: [
    { id: LINA, name: "LINA CHRAIBI", login: null, agencyId: SUD, isActive: true },
    { id: OMAR, name: "OMAR BENNANI", login: null, agencyId: NORD, isActive: true },
    { id: SARA, name: "SARA ALAMI", login: null, agencyId: NORD, isActive: true },
  ],
  sales: [
    ...sales(3, {}),
    ...sales(1, { day: "2026-10-02", sellerId: LINA }),
    ...sales(1, { day: "2026-10-09", typeId: FTTH }),
    ...sales(2, { day: "2026-10-05", agencyId: SUD, sellerId: LINA, typeId: FTTH }),
    ...sales(1, { day: "2026-10-06", agencyId: SUD, sellerId: null }),
    ...sales(4, { day: "2026-10-09", agencyId: SUD, sellerId: LINA }),
  ],
  unknownOffers: [],
  coveredDays: ["2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06", "2026-10-09"],
};

/** The values of exported rows, without their styling. */
const plain = (rows: ExcelRow[]) =>
  rows.map((row) => row.map((cell) => (typeof cell === "object" && cell !== null && !(cell instanceof Date) ? (cell.value ?? null) : cell)));

const daily = overTime(data, "day", "agency");
const weekly = overTime(data, "week", "agency");

describe("dates", () => {
  it("writes a span of days compactly", () => {
    expect(formatSpan("2026-10-05", "2026-10-09")).toBe("5 → 9 oct.");
    expect(formatSpan("2026-09-28", "2026-10-04")).toBe("28 sept. → 4 oct.");
    expect(formatSpan("2026-12-28", "2027-01-03")).toBe("28 déc. → 3 janv.");
    expect(formatSpan("2026-10-09", "2026-10-09")).toBe("9 oct.");
  });

  it("finds the working days without report before the last day", () => {
    // Sunday the 4th is not worked; the last day itself is not looked at.
    expect(daysWithoutReport(data.range, data.coveredDays, WORKING_CALENDAR)).toEqual(["2026-10-03", "2026-10-07", "2026-10-08"]);
    expect(daysWithoutReport({ from: "2026-10-05", to: "2026-10-07" }, [], WORKING_CALENDAR)).toEqual(["2026-10-05", "2026-10-06"]);
    expect(daysWithoutReport({ from: "2026-10-01", to: "2026-10-02" }, ["2026-10-01", "2026-10-02"], WORKING_CALENDAR)).toEqual([]);
    expect(daysWithoutReport({ from: "2026-10-01", to: "2026-10-05" }, [], { weeklyOff: [0, 6], holidays: new Set(["2026-10-02"]) })).toEqual([
      "2026-10-01",
    ]);
  });

  it("names the days without report in one line", () => {
    expect(missingDaysLabel([])).toBeNull();
    expect(missingDaysLabel(["2026-10-03"])).toBe("1 jour sans rapport : 03 oct.");
    expect(missingDaysLabel(["2026-10-03", "2026-10-05", "2026-10-06"])).toBe("3 jours sans rapport : 03, 05, 06 oct.");
    expect(missingDaysLabel(["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-05"], 3)).toBe("4 jours sans rapport : 01, 02, 03… oct.");
  });
});

describe("monthFigures", () => {
  it("gives the month, its last day with a report, the week of that day and the average per day with a report", () => {
    expect(monthFigures(daily, weekly)).toEqual({
      total: 12,
      lastDay: { day: "2026-10-09", sales: 5 },
      week: { week: 41, from: "2026-10-05", to: "2026-10-09", sales: 8 },
      reportDays: 5,
      dailyAverage: 12 / 5,
    });
  });

  it("follows the offer the series were filtered on", () => {
    const figures = monthFigures(overTime(data, "day", "agency", FTTH), overTime(data, "week", "agency", FTTH));
    expect(figures).toMatchObject({ total: 3, lastDay: { sales: 1 }, week: { sales: 3 }, dailyAverage: 3 / 5 });
  });

  it("stops the week at the last day with a report", () => {
    const longer = { ...data, range: { from: "2026-10-01", to: "2026-10-14" } };
    const figures = monthFigures(overTime(longer, "day", "agency"), overTime(longer, "week", "agency"));
    expect(figures.lastDay).toEqual({ day: "2026-10-09", sales: 5 });
    expect(figures.week).toEqual({ week: 41, from: "2026-10-05", to: "2026-10-09", sales: 8 });
  });

  it("has no last day or average without any report", () => {
    const none = { ...data, sales: [], coveredDays: [] };
    expect(monthFigures(overTime(none, "day", "agency"), overTime(none, "week", "agency"))).toEqual({
      total: 0,
      lastDay: null,
      week: null,
      reportDays: 0,
      dailyAverage: null,
    });
  });
});

describe("colorSlots", () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `A${i + 1}` }));

  it("gives each item its colour by position", () => {
    expect(colorSlots(items(2))).toEqual({
      slots: [
        { key: "s1", name: "A1", color: "var(--chart-1)" },
        { key: "s2", name: "A2", color: "var(--chart-2)" },
      ],
      slotOf: [0, 1],
    });
    expect(colorSlots(items(8)).slots.map((s) => s.color).at(-1)).toBe("var(--chart-8)");
    expect(colorSlots([])).toEqual({ slots: [], slotOf: [] });
  });

  it("folds what exceeds the eight colours into one grey slot", () => {
    const { slots, slotOf } = colorSlots(items(10));
    expect(slots).toHaveLength(9);
    expect(new Set(slots.map((s) => s.color)).size).toBe(9);
    expect(slots[8]).toEqual({ key: "others", name: "Autres", color: "var(--chart-muted)" });
    expect(slotOf).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 8]);
  });
});

describe("axisTicks", () => {
  it("steps by round numbers up to the first tick that holds the maximum", () => {
    expect(axisTicks(35)).toEqual([0, 10, 20, 30, 40]);
    expect(axisTicks(40)).toEqual([0, 10, 20, 30, 40]);
    expect(axisTicks(138)).toEqual([0, 50, 100, 150]);
    expect(axisTicks(1000)).toEqual([0, 500, 1000]);
    expect(axisTicks(9)).toEqual([0, 5, 10]);
    expect(axisTicks(8)).toEqual([0, 2, 4, 6, 8]);
  });

  it("never steps by a fraction of a sale", () => {
    expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
    expect(axisTicks(1)).toEqual([0, 1]);
    expect(axisTicks(0)).toEqual([0, 1]);
  });
});

describe("evolution", () => {
  const chart = evolution(daily, weekly);

  it("stacks the agencies day by day, with the days without report told apart", () => {
    expect(chart.series).toEqual([
      { key: `s${NORD}`, name: "NORD", color: "var(--chart-1)" },
      { key: `s${SUD}`, name: "SUD", color: "var(--chart-2)" },
    ]);
    expect(chart.day).toHaveLength(9);
    expect(chart.day[0]).toEqual({ key: "2026-10-01", tick: "1", title: "jeu. 1 oct.", covered: true, values: [3, 0], total: 3 });
    expect(chart.day[8]).toEqual({ key: "2026-10-09", tick: "9", title: "ven. 9 oct.", covered: true, values: [1, 4], total: 5 });
    expect(chart.day.filter((p) => !p.covered).map((p) => p.tick)).toEqual(["3", "4", "7", "8"]);
  });

  it("stacks them week by week", () => {
    expect(chart.week).toEqual([
      { key: "2026-10-01", tick: "S40", title: "S40 · 1 → 4 oct.", covered: true, values: [4, 0], total: 4 },
      { key: "2026-10-05", tick: "S41", title: "S41 · 5 → 9 oct.", covered: true, values: [1, 7], total: 8 },
    ]);
  });

  it("adds up the agencies that share the last slot", () => {
    const series: TimeSeries = {
      buckets: [{ from: "2026-10-01", to: "2026-10-01", week: null, covered: true }],
      rows: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: `A${i + 1}`, counts: [i + 1], total: i + 1 })),
      totals: [55],
      total: 55,
    };
    const folded = evolution(series, series);
    expect(folded.series.map((s) => s.name).slice(-2)).toEqual(["A8", "Autres"]);
    expect(folded.day[0].values).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 19]);
  });
});

describe("agencyBars", () => {
  it("sorts the agencies by sales and splits each bar by offer", () => {
    expect(agencyBars(summarize(data), data.types)).toEqual({
      series: [
        { key: `s${PSP}`, name: "PSP", color: "var(--chart-1)" },
        { key: `s${FTTH}`, name: "FTTH", color: "var(--chart-2)" },
      ],
      legend: [
        { key: `s${PSP}`, name: "PSP", color: "var(--chart-1)" },
        { key: `s${FTTH}`, name: "FTTH", color: "var(--chart-2)" },
      ],
      bars: [
        {
          key: String(SUD),
          name: "SUD",
          total: 7,
          segments: [
            { slot: 0, value: 5 },
            { slot: 1, value: 2 },
          ],
        },
        {
          key: String(NORD),
          name: "NORD",
          total: 5,
          segments: [
            { slot: 0, value: 4 },
            { slot: 1, value: 1 },
          ],
        },
      ],
      max: 7,
    });
  });

  it("keeps the colour of an offer when it is the only one shown", () => {
    const bars = agencyBars(summarize(data, FTTH), data.types);
    expect(bars.legend).toEqual([{ key: `s${FTTH}`, name: "FTTH", color: "var(--chart-2)" }]);
    expect(bars.bars.map((b) => [b.name, b.total, b.segments])).toEqual([
      ["SUD", 2, [{ slot: 1, value: 2 }]],
      ["NORD", 1, [{ slot: 1, value: 1 }]],
    ]);
    expect(bars.max).toBe(2);
  });

  it("keeps every agency, in alphabetical order, when nothing was sold", () => {
    const bars = agencyBars(summarize({ ...data, sales: [] }), data.types);
    expect(bars.bars).toEqual([
      { key: String(NORD), name: "NORD", total: 0, segments: [] },
      { key: String(SUD), name: "SUD", total: 0, segments: [] },
    ]);
    expect(bars.legend).toEqual([]);
    expect(bars.max).toBe(0);
  });
});

describe("detail table", () => {
  it("shows the agencies and their people by offer", () => {
    const view = forfaitView(summarize(data), data.types);
    expect(view.columns).toEqual([
      { key: `t${PSP}`, label: "PSP" },
      { key: `t${FTTH}`, label: "FTTH" },
    ]);
    expect(view.agencies).toEqual([
      {
        key: String(NORD),
        name: "NORD",
        counts: [4, 1],
        total: 5,
        people: [
          { key: String(SARA), name: "SARA ALAMI", other: false, counts: [3, 1], total: 4 },
          { key: String(OMAR), name: "OMAR BENNANI", other: false, counts: [0, 0], total: 0 },
          // A user of SUD who sold at NORD.
          { key: String(LINA), name: "LINA CHRAIBI", other: true, counts: [1, 0], total: 1 },
        ],
      },
      {
        key: String(SUD),
        name: "SUD",
        counts: [5, 2],
        total: 7,
        people: [
          { key: String(LINA), name: "LINA CHRAIBI", other: false, counts: [4, 2], total: 6 },
          // Sales without seller are not "someone else".
          { key: "unknown", name: UNKNOWN_SELLER, other: false, counts: [1, 0], total: 1 },
        ],
      },
    ]);
    expect(view).toMatchObject({ totals: [9, 3], total: 12, withTotal: true });
  });

  it("shows the only offer of a filtered summary, without repeating it as a total", () => {
    const view = forfaitView(summarize(data, FTTH), data.types, FTTH);
    expect(view.columns.map((c) => c.label)).toEqual(["FTTH"]);
    expect(view.agencies.map((a) => [a.name, a.counts, a.total])).toEqual([
      ["NORD", [1], 1],
      ["SUD", [2], 2],
    ]);
    expect(view).toMatchObject({ totals: [3], total: 3, withTotal: false });
    expect(detailRows(view)[0]).toEqual(["Agence", "Utilisateur", "FTTH"]);
    expect(plain(detailRows(view)).at(-1)).toEqual(["Total", null, 3]);
  });

  it("gives the same table for each day that has a report", () => {
    const days = periodViews(data, "day");
    // The 3rd, 4th, 7th and 8th have no report: they cannot be chosen.
    expect(days.map((d) => [d.key, d.label, d.slug])).toEqual([
      ["2026-10-01", "jeu. 1 oct.", "2026-10-01"],
      ["2026-10-02", "ven. 2 oct.", "2026-10-02"],
      ["2026-10-05", "lun. 5 oct.", "2026-10-05"],
      ["2026-10-06", "mar. 6 oct.", "2026-10-06"],
      ["2026-10-09", "ven. 9 oct.", "2026-10-09"],
    ]);
    // The columns are those of the month, whatever was sold that day.
    expect(days.every((d) => d.view.columns.map((c) => c.label).join() === "PSP,FTTH")).toBe(true);

    const first = days[0].view;
    expect(first.agencies.map((a) => [a.name, a.counts, a.total])).toEqual([
      ["NORD", [3, 0], 3],
      ["SUD", [0, 0], 0],
    ]);
    // The users of an agency are listed even on a day without sale; a visitor only when they sold.
    expect(first.agencies[0].people.map((person) => [person.name, person.total])).toEqual([
      ["SARA ALAMI", 3],
      ["OMAR BENNANI", 0],
    ]);
    expect(first).toMatchObject({ totals: [3, 0], total: 3, withTotal: true });
    expect(days.at(-1)!.view).toMatchObject({ totals: [4, 1], total: 5 });
    // The days add up to the month.
    expect(days.reduce((sum, d) => sum + d.view.total, 0)).toBe(summarize(data).total);
  });

  it("gives the same table for each week", () => {
    const weeks = periodViews(data, "week");
    expect(weeks.map((w) => [w.key, w.label, w.slug])).toEqual([
      ["2026-10-01", "S40 · 1 → 4 oct.", "S40"],
      ["2026-10-05", "S41 · 5 → 9 oct.", "S41"],
    ]);
    expect(weeks[0].view.agencies[0]).toMatchObject({ name: "NORD", counts: [4, 0], total: 4 });
    expect(weeks[0].view.agencies[0].people.map((person) => [person.name, person.other, person.total])).toEqual([
      ["SARA ALAMI", false, 3],
      ["OMAR BENNANI", false, 0],
      ["LINA CHRAIBI", true, 1],
    ]);
    expect(weeks[1].view).toMatchObject({ totals: [5, 3], total: 8 });
    expect(weeks.reduce((sum, w) => sum + w.view.total, 0)).toBe(summarize(data).total);
  });

  it("keeps one offer on request, and leaves out a week without report", () => {
    const fibre = periodViews(data, "week", FTTH);
    expect(fibre[1].view.columns.map((c) => c.label)).toEqual(["FTTH"]);
    expect(fibre[1].view).toMatchObject({ totals: [3], total: 3, withTotal: false });
    expect(fibre[0].view.total).toBe(0);

    const lateReports = periodViews({ ...data, coveredDays: ["2026-10-06", "2026-10-09"] }, "week");
    expect(lateReports.map((w) => w.slug)).toEqual(["S41"]);
    expect(periodViews({ ...data, coveredDays: [] }, "day")).toEqual([]);
  });

  it("exports what the table shows, every agency unfolded", () => {
    const rows = detailRows(periodViews(data, "week")[1].view);
    expect(plain(rows)).toEqual([
      ["Agence", "Utilisateur", "PSP", "FTTH", "Total"],
      ["NORD", null, 0, 1, 1],
      ["NORD", "SARA ALAMI", 0, 1, 1],
      ["NORD", "OMAR BENNANI", 0, 0, 0],
      ["SUD", null, 5, 2, 7],
      ["SUD", "LINA CHRAIBI", 4, 2, 6],
      ["SUD", UNKNOWN_SELLER, 1, 0, 1],
      ["Total", null, 5, 3, 8],
    ]);
    // The lines of agencies and the total are bold, like the totals of every line.
    expect(rows[1][0]).toEqual({ value: "NORD", bold: true });
    expect(rows[2]).toEqual(["NORD", "SARA ALAMI", { value: 0, bold: false }, { value: 1, bold: false }, { value: 1, bold: true }]);
    expect(rows.at(-1)![0]).toEqual({ value: "Total", bold: true });
    // Without the users: the agencies alone, and no column for a user.
    expect(plain(detailRows(periodViews(data, "week")[1].view, false))).toEqual([
      ["Agence", "PSP", "FTTH", "Total"],
      ["NORD", 0, 1, 1],
      ["SUD", 5, 2, 7],
      ["Total", 5, 3, 8],
    ]);
    // Someone who sold at an agency that is not theirs is marked.
    expect(plain(detailRows(periodViews(data, "week")[0].view))[4]).toEqual(["NORD", "LINA CHRAIBI (autre)", 1, 0, 1]);
  });
});

describe("objectivesView", () => {
  const indicator = (id: number, name: string, typeId: number, flags: Partial<IndicatorDef> = {}): IndicatorDef => ({
    id,
    name,
    rule: { productTypeIds: [typeId] },
    derivedFromId: null,
    derivedPercent: null,
    isMain: true,
    inHome: false,
    sortOrder: id,
    ...flags,
  });
  const facts = (n: number, fact: Partial<OrderFact>): OrderFact[] =>
    Array.from({ length: n }, () => ({
      agencyId: NORD,
      sellerId: SARA,
      day: "2026-10-05",
      orderType: "Acquisition",
      migrationType: "-",
      offer: "Forfait 49",
      productTypeId: PSP,
      planId: null,
      ...fact,
    }));
  const [IND_PSP, IND_FLEXI, IND_FTTH] = [1, 2, 3];
  // Data up to the 9th: 8 working days out of the 27 of October 2026.
  const input: TrackingInput = {
    progress: monthProgress("2026-10-01", "2026-10-09", WORKING_CALENDAR),
    calendar: WORKING_CALENDAR,
    indicators: [
      indicator(IND_PSP, "PSP", PSP),
      indicator(IND_FLEXI, "FLEXI", PSP, { isMain: false }),
      indicator(IND_FTTH, "FTTH", FTTH, { inHome: true }),
    ],
    agencies: data.agencies,
    sellers: data.sellers,
    objectives: [
      { sellerId: SARA, indicatorId: IND_PSP, agencyId: NORD, value: 27 },
      { sellerId: SARA, indicatorId: IND_FTTH, agencyId: NORD, value: 0 },
      { sellerId: OMAR, indicatorId: IND_PSP, agencyId: NORD, value: 54 },
    ],
    facts: [...facts(8, {}), ...facts(2, { sellerId: LINA }), ...facts(1, { agencyId: SUD, sellerId: LINA, productTypeId: FTTH, offer: "Fibre 100" })],
    productTypes: [
      { id: PSP, name: "PSP", sortOrder: 10 },
      { id: FTTH, name: "FTTH", sortOrder: 20 },
    ],
    plans: [],
  };
  const view = objectivesView(computeTracking(input))!;

  it("lists every objective and flags the main ones, which lead with the HOME total", () => {
    expect(view.columns).toEqual([
      { key: `i${IND_PSP}`, name: "PSP", main: true, counted: true },
      { key: `i${IND_FLEXI}`, name: "FLEXI", main: false, counted: true },
      { key: `i${IND_FTTH}`, name: "FTTH", main: true, counted: true },
      { key: "home", name: "HOME", main: true, counted: true },
    ]);
    expect([view.worked, view.workingDays]).toEqual([8, 27]);
  });

  it("compares each agency and each of its users with their objective", () => {
    const [nord, sud] = view.agencies;
    expect(nord.name).toBe("NORD");
    // 10 sales at the point of sale against 27 + 54: at this pace, 10 × 27 / 8 by the end of the month.
    expect(nord.cells[0]).toEqual({ realised: 10, objective: 81, projectedRate: (10 * 27) / (8 * 81) });
    // The visitor from SUD counts for the agency but is not one of its users.
    expect(nord.members).toEqual([
      { key: String(OMAR), name: "OMAR BENNANI", cells: [{ realised: 0, objective: 54, projectedRate: 0 }, expect.anything(), expect.anything(), expect.anything()] },
      { key: String(SARA), name: "SARA ALAMI", cells: [{ realised: 8, objective: 27, projectedRate: 1 }, expect.anything(), expect.anything(), expect.anything()] },
    ]);
    expect(sud.members.map((m) => [m.name, m.cells.map((c) => c?.realised)])).toEqual([["LINA CHRAIBI", [2, 2, 1, 1]]]);
  });

  it("shows no objective where there is none, or where it is zero", () => {
    const [nord, sud] = view.agencies;
    expect(nord.cells[2]).toEqual({ realised: 0, objective: null, projectedRate: null });
    expect(sud.cells).toEqual([
      { realised: 0, objective: null, projectedRate: null },
      { realised: 0, objective: null, projectedRate: null },
      { realised: 1, objective: null, projectedRate: null },
      { realised: 1, objective: null, projectedRate: null },
    ]);
  });

  it("ends with the total of the agencies", () => {
    expect(view.total).toMatchObject({ key: "total", name: "Total" });
    expect(view.total.cells[0]).toEqual({ realised: 10, objective: 81, projectedRate: (10 * 27) / (8 * 81) });
    expect(view.total.cells[2]).toMatchObject({ realised: 1, objective: null });
  });

  it("keeps an objective that cannot be counted, without figure", () => {
    const uncounted = objectivesView(
      computeTracking({
        ...input,
        indicators: [...input.indicators, indicator(4, "BIR", PSP, { rule: null, isMain: false }), indicator(5, "ADSL", PSP, { rule: null })],
        objectives: [...input.objectives, { sellerId: SARA, indicatorId: 4, agencyId: NORD, value: 3 }, { sellerId: SARA, indicatorId: 5, agencyId: NORD, value: 6 }],
      }),
    )!;
    expect(uncounted.columns.map((c) => [c.name, c.main, c.counted])).toEqual([
      ["PSP", true, true],
      ["FLEXI", false, true],
      ["FTTH", true, true],
      ["HOME", true, true],
      ["BIR", false, false],
      // A main objective whose offer is missing from the forfaits list stays in front, flagged.
      ["ADSL", true, false],
    ]);
    expect(uncounted.agencies[0].cells.slice(4)).toEqual([
      { realised: null, objective: 3, projectedRate: null },
      { realised: null, objective: 6, projectedRate: null },
    ]);
  });

  it("exports the objectives shown: sales, objective and projected rate of each", () => {
    const main = objectiveRows(view, false);
    expect(main[0]).toEqual([
      "Agence",
      "Utilisateur",
      "PSP réalisé",
      "PSP objectif",
      "PSP TRO prévu",
      "FTTH réalisé",
      "FTTH objectif",
      "FTTH TRO prévu",
      "HOME réalisé",
      "HOME objectif",
      "HOME TRO prévu",
    ]);
    expect(plain(main).map((row) => row.slice(0, 5))).toEqual([
      ["Agence", "Utilisateur", "PSP réalisé", "PSP objectif", "PSP TRO prévu"],
      ["NORD", null, 10, 81, (10 * 27) / (8 * 81)],
      ["NORD", "OMAR BENNANI", 0, 54, 0],
      ["NORD", "SARA ALAMI", 8, 27, 1],
      ["SUD", null, 0, null, null],
      ["SUD", "LINA CHRAIBI", 2, null, null],
      ["Total", null, 10, 81, (10 * 27) / (8 * 81)],
    ]);
    // The rate is a fraction shown as a percentage.
    expect(main[1][4]).toEqual({ value: (10 * 27) / (8 * 81), bold: true, format: "0%" });
    // Without the users: one line per agency and the total.
    expect(plain(objectiveRows(view, false, false)).map((row) => row.slice(0, 4))).toEqual([
      ["Agence", "PSP réalisé", "PSP objectif", "PSP TRO prévu"],
      ["NORD", 10, 81, (10 * 27) / (8 * 81)],
      ["SUD", 0, null, null],
      ["Total", 10, 81, (10 * 27) / (8 * 81)],
    ]);
    // Every objective on request.
    expect(objectiveRows(view, true)[0]).toHaveLength(2 + 4 * 3);
    expect(objectiveRows(view, true)[0].slice(5, 8)).toEqual(["FLEXI réalisé", "FLEXI objectif", "FLEXI TRO prévu"]);
  });

  it("is absent when the month has no objective or nothing to follow", () => {
    expect(objectivesView(computeTracking({ ...input, objectives: [] }))).toBeNull();
    expect(objectivesView(computeTracking({ ...input, indicators: [] }))).toBeNull();
    // Objectives that are all zero compare nothing.
    expect(objectivesView(computeTracking({ ...input, objectives: [{ sellerId: SARA, indicatorId: IND_PSP, agencyId: NORD, value: 0 }] }))).toBeNull();
  });
});

describe("side offers", () => {
  it("names the offers the dashboard does not follow, however they are written", () => {
    const types = [
      { id: 1, name: "PSP" },
      { id: 2, name: "prepaye" },
      { id: 3, name: "SERVICE" },
      { id: 4, name: "Prépayé Plus" },
    ];
    expect([...sideOfferIds(types)]).toEqual([2, 3]);
  });
});

describe("shares", () => {
  const names = ["49", "99", "149", "199", "249", "499", "119"];
  // Each forfait has two désignations; NORD sells both of the first one, SUD only the last forfait.
  const nord = [30, 20, 0, 5, 5, 3, 1];
  const sud = [0, 0, 0, 0, 0, 0, 2];
  const breakdown: Breakdown = {
    categories: names.map((name, i) => ({
      key: `p${i}`,
      name,
      total: nord[i] + sud[i],
      lines: [
        { key: `o${i}a`, name: `Forfait ${name} A`, total: nord[i] + sud[i] - Math.floor(nord[i] / 3) },
        { key: `o${i}b`, name: `Forfait ${name} B`, total: Math.floor(nord[i] / 3) },
      ],
    })),
    agencies: [
      { agencyId: NORD, name: "NORD", total: 64, counts: nord, lines: nord.map((n) => [n - Math.floor(n / 3), Math.floor(n / 3)]) },
      { agencyId: SUD, name: "SUD", total: 2, counts: sud, lines: sud.map((n) => [n, 0]) },
      { agencyId: 3, name: "EST", total: 0, counts: names.map(() => 0), lines: names.map(() => [0, 0]) },
    ],
  };
  const view = shares(breakdown);
  const scope = (name: string) => view.scopes.find((s) => s.name === name)!;

  it("colours the five most sold forfaits and gathers the rest, the same way for every agency", () => {
    expect(view.series.map((s) => [s.name, s.color])).toEqual([
      ["49", "var(--chart-1)"],
      ["99", "var(--chart-2)"],
      ["149", "var(--chart-3)"],
      ["199", "var(--chart-4)"],
      ["249", "var(--chart-5)"],
      ["Autres", "var(--chart-muted)"],
    ]);
    // Segments follow the series; a forfait the agency did not sell has none.
    expect(scope("NORD").segments).toEqual([
      { slot: 0, value: 30 },
      { slot: 1, value: 20 },
      { slot: 3, value: 5 },
      { slot: 4, value: 5 },
      { slot: 5, value: 4 },
    ]);
    expect(scope("SUD").segments).toEqual([{ slot: 5, value: 2 }]);
    expect(scope("EST")).toMatchObject({ total: 0, segments: [], groups: [] });
  });

  it("starts with all the agencies together, then each agency", () => {
    expect(view.scopes.map((s) => [s.key, s.name, s.total])).toEqual([
      [ALL_AGENCIES, "Toutes les agences", 66],
      [String(NORD), "NORD", 64],
      [String(SUD), "SUD", 2],
      ["3", "EST", 0],
    ]);
    expect(view.scopes[0].segments.reduce((sum, s) => sum + s.value, 0)).toBe(66);
    expect(view.scopes[0].groups.map((g) => [g.name, g.value])).toEqual([
      ["49", 30],
      ["99", 20],
      ["199", 5],
      ["249", 5],
      // Sold as much: they keep the order of the forfaits.
      ["499", 3],
      ["119", 3],
    ]);
  });

  it("lists every forfait an agency sold with its désignations and their exact figures", () => {
    const groups = scope("NORD").groups;
    // Nothing is cut: the figures add up to the total, forfait by forfait.
    expect(groups.map((g) => [g.name, g.value, g.slot])).toEqual([
      ["49", 30, 0],
      ["99", 20, 1],
      ["199", 5, 3],
      ["249", 5, 4],
      ["499", 3, 5],
      ["119", 1, 5],
    ]);
    expect(groups.reduce((sum, g) => sum + g.value, 0)).toBe(64);
    expect(groups[0].lines).toEqual([
      { key: "o0a", name: "Forfait 49 A", value: 20 },
      { key: "o0b", name: "Forfait 49 B", value: 10 },
    ]);
    expect(groups.every((g) => g.lines.reduce((sum, l) => sum + l.value, 0) === g.value)).toBe(true);
    // A désignation the agency did not sell is not listed.
    expect(groups.at(-1)!.lines).toEqual([{ key: "o6a", name: "Forfait 119 A", value: 1 }]);
  });

  it("needs no « Autres » for five forfaits or fewer", () => {
    const few: Breakdown = {
      categories: breakdown.categories.slice(0, 2),
      agencies: [{ agencyId: NORD, name: "NORD", total: 4, counts: [3, 1], lines: [[3, 0], [1, 0]] }],
    };
    expect(shares(few).series.map((s) => s.name)).toEqual(["49", "99"]);
  });

  it("writes the désignations as a sheet", () => {
    expect(designationRows([{ agency: "NORD", type: "PSP", plan: null, designation: "Forfait 49", sales: 3 }])).toEqual([
      ["Agence", "Offre", "Forfait", "Désignation", "Ventes"],
      ["NORD", "PSP", null, "Forfait 49", 3],
    ]);
  });
});

describe("detailData", () => {
  const P49 = 501;
  const P99 = 502;
  const withPlans: SalesData = {
    ...data,
    plans: [
      { id: P49, typeId: PSP, name: "49" },
      { id: P99, typeId: PSP, name: "99" },
    ],
    sales: [...sales(3, { planId: P49 }), ...sales(2, { planId: P99 }), ...sales(1, { planId: null }), ...sales(4, { typeId: FTTH, agencyId: SUD, sellerId: LINA })],
  };

  it("splits PSP into PSP49 and PSP 69+, in its place among the offers", () => {
    const split = detailData(withPlans);
    expect(split.types.map((t) => t.name)).toEqual(["PSP49", "PSP 69+", "FTTH"]);
    const view = forfaitView(summarize(split), split.types);
    expect(view.columns.map((c) => c.label)).toEqual(["PSP49", "PSP 69+", "FTTH"]);
    // A PSP sale without forfait goes with the forfaits above 49.
    expect(view.totals).toEqual([3, 3, 4]);
    expect(view.total).toBe(10);
    expect(view.agencies[0]).toMatchObject({ name: "NORD", counts: [3, 3, 0], total: 6 });
  });

  it("keeps the chosen offer only, PSP still in two columns", () => {
    const psp = detailData(withPlans, PSP);
    expect(psp.types.map((t) => t.name)).toEqual(["PSP49", "PSP 69+"]);
    expect(forfaitView(summarize(psp), psp.types)).toMatchObject({ totals: [3, 3], total: 6, withTotal: true });
    const fibre = detailData(withPlans, FTTH);
    expect(fibre.types.map((t) => t.name)).toEqual(["FTTH"]);
    expect(forfaitView(summarize(fibre), fibre.types)).toMatchObject({ totals: [4], total: 4, withTotal: false });
  });

  it("counts the days and weeks the same way", () => {
    const weeks = periodViews(detailData(withPlans), "week");
    expect(weeks[0].view.columns.map((c) => c.label)).toEqual(["PSP49", "PSP 69+", "FTTH"]);
    expect(weeks.reduce((sum, w) => sum + w.view.total, 0)).toBe(10);
  });
});
