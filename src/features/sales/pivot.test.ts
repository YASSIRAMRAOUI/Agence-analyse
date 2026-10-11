import { describe, expect, it } from "vitest";
import { breakdown, buckets, designationCounts, isoWeek, overTime, summarize, timeTable, UNKNOWN_SELLER, withoutTypes } from "./pivot";
import type { Sale, SalesData } from "./queries";

const [NORD, SUD] = [1, 2];
const [PSP, FTTH, IDAR] = [10, 20, 30];
const [SARA, OMAR, LINA, YANIS, NORA] = [1, 2, 3, 4, 5];

function sales(n: number, sale: Partial<Sale>): Sale[] {
  return Array.from({ length: n }, () => ({ day: "2026-10-01", agencyId: NORD, sellerId: SARA, typeId: PSP, planId: null, offerId: 0, ...sale }));
}

// October 2026 starts on a Thursday: the 4th is a Sunday, the 5th opens week 41.
const data: SalesData = {
  range: { from: "2026-10-01", to: "2026-10-09" },
  agencies: [
    { id: NORD, code: "N1", name: "NORD" },
    { id: SUD, code: "S1", name: "SUD" },
  ],
  types: [
    { id: PSP, name: "PSP" },
    { id: FTTH, name: "FTTH" },
    { id: IDAR, name: "IDAR" },
  ],
  plans: [],
  offers: [],
  sellers: [
    { id: LINA, name: "LINA CHRAIBI", login: null, agencyId: SUD, isActive: true },
    { id: NORA, name: "NORA FASSI", login: null, agencyId: NORD, isActive: false },
    { id: OMAR, name: "OMAR BENNANI", login: null, agencyId: NORD, isActive: true },
    { id: SARA, name: "SARA ALAMI", login: "sara.alami", agencyId: NORD, isActive: true },
    { id: YANIS, name: "YANIS DRISSI", login: null, agencyId: null, isActive: true },
  ],
  sales: [
    ...sales(3, {}),
    ...sales(1, { day: "2026-10-05" }),
    ...sales(1, { day: "2026-10-06", typeId: FTTH }),
    // A user of SUD and someone without agency selling at NORD.
    ...sales(1, { day: "2026-10-02", sellerId: LINA }),
    ...sales(1, { day: "2026-10-09", sellerId: YANIS, typeId: IDAR }),
    ...sales(2, { day: "2026-10-05", agencyId: SUD, sellerId: LINA, typeId: FTTH }),
    ...sales(1, { day: "2026-10-03", agencyId: SUD, sellerId: null }),
  ],
  unknownOffers: [],
  coveredDays: ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-05", "2026-10-06", "2026-10-09"],
};

describe("isoWeek", () => {
  it("numbers weeks from Monday to Sunday", () => {
    expect(isoWeek("2026-10-04")).toBe(40);
    expect(isoWeek("2026-10-05")).toBe(41);
    expect(isoWeek("2026-10-11")).toBe(41);
    expect(isoWeek("2026-10-12")).toBe(42);
  });

  it("gives the days around New Year to the year that holds their Thursday", () => {
    // 2026 ends on a Thursday: its last week is the 53rd and runs until Sunday 3 January.
    expect(isoWeek("2026-12-28")).toBe(53);
    expect(isoWeek("2026-12-31")).toBe(53);
    expect(isoWeek("2027-01-01")).toBe(53);
    expect(isoWeek("2027-01-03")).toBe(53);
    expect(isoWeek("2027-01-04")).toBe(1);
    // 2026 starts on a Thursday: its first week opens on Monday 29 December 2025.
    expect(isoWeek("2025-12-28")).toBe(52);
    expect(isoWeek("2025-12-29")).toBe(1);
    expect(isoWeek("2026-01-01")).toBe(1);
  });
});

describe("buckets", () => {
  it("makes one bucket per day, covered or not", () => {
    const days = buckets({ from: "2026-09-29", to: "2026-10-02" }, "day", ["2026-09-30", "2026-10-02"]);
    expect(days).toEqual([
      { from: "2026-09-29", to: "2026-09-29", week: null, covered: false },
      { from: "2026-09-30", to: "2026-09-30", week: null, covered: true },
      { from: "2026-10-01", to: "2026-10-01", week: null, covered: false },
      { from: "2026-10-02", to: "2026-10-02", week: null, covered: true },
    ]);
  });

  it("keeps a week whole across a month boundary", () => {
    expect(buckets({ from: "2026-09-28", to: "2026-10-06" }, "week")).toEqual([
      { from: "2026-09-28", to: "2026-10-04", week: 40, covered: false },
      { from: "2026-10-05", to: "2026-10-06", week: 41, covered: false },
    ]);
  });

  it("starts with a partial week when the period does not start on a Monday", () => {
    expect(buckets(data.range, "week").map((b) => [b.from, b.to, b.week])).toEqual([
      ["2026-10-01", "2026-10-04", 40],
      ["2026-10-05", "2026-10-09", 41],
    ]);
  });

  it("numbers the weeks across a year boundary", () => {
    expect(buckets({ from: "2026-12-28", to: "2027-01-05" }, "week").map((b) => [b.from, b.to, b.week])).toEqual([
      ["2026-12-28", "2027-01-03", 53],
      ["2027-01-04", "2027-01-05", 1],
    ]);
  });

  it("covers a week as soon as one of its days has a report", () => {
    const weeks = buckets({ from: "2026-10-01", to: "2026-10-14" }, "week", ["2026-10-03"]);
    expect(weeks.map((b) => [b.week, b.covered])).toEqual([
      [40, true],
      [41, false],
      [42, false],
    ]);
  });
});

describe("summarize", () => {
  const summary = summarize(data);
  const [nord, sud] = summary.agencies;

  it("counts the sales of the followed agencies by offer", () => {
    expect(summary.total).toBe(10);
    expect(summary.byType).toEqual({ [PSP]: 6, [FTTH]: 3, [IDAR]: 1 });
    expect(summary.agencies.map((a) => [a.name, a.code, a.total])).toEqual([
      ["NORD", "N1", 7],
      ["SUD", "S1", 3],
    ]);
    expect(nord.byType).toEqual({ [PSP]: 5, [FTTH]: 1, [IDAR]: 1 });
    expect(sud.byType).toEqual({ [PSP]: 1, [FTTH]: 2 });
  });

  it("lists the users of an agency first, even without a sale", () => {
    expect(nord.sellers.map((s) => [s.name, s.attached, s.total])).toEqual([
      ["SARA ALAMI", true, 5],
      ["OMAR BENNANI", true, 0],
      ["LINA CHRAIBI", false, 1],
      ["YANIS DRISSI", false, 1],
    ]);
    expect(nord.sellers[0]).toMatchObject({ sellerId: SARA, login: "sara.alami", byType: { [PSP]: 4, [FTTH]: 1 } });
    expect(nord.sellers[1].byType).toEqual({});
  });

  it("marks as not attached whoever sold at an agency that is not theirs", () => {
    // LINA is a user of SUD: attached there, a visitor at NORD, with her sales split between the two.
    expect(nord.sellers.find((s) => s.sellerId === LINA)).toMatchObject({ attached: false, byType: { [PSP]: 1 }, total: 1 });
    expect(sud.sellers.find((s) => s.sellerId === LINA)).toMatchObject({ attached: true, byType: { [FTTH]: 2 }, total: 2 });
    expect(nord.sellers.find((s) => s.sellerId === YANIS)?.attached).toBe(false);
  });

  it("groups the sales without seller under one line", () => {
    expect(sud.sellers.at(-1)).toEqual({ sellerId: null, name: UNKNOWN_SELLER, login: null, attached: false, byType: { [PSP]: 1 }, total: 1 });
  });

  it("leaves out a former user who sold nothing, and keeps one who did", () => {
    expect(nord.sellers.some((s) => s.sellerId === NORA)).toBe(false);
    const withFormer = summarize({ ...data, sales: sales(2, { sellerId: NORA }) });
    expect(withFormer.agencies[0].sellers.map((s) => [s.name, s.attached, s.total])).toEqual([
      ["NORA FASSI", true, 2],
      ["OMAR BENNANI", true, 0],
      ["SARA ALAMI", true, 0],
    ]);
  });

  it("keeps a single offer on request", () => {
    const ftth = summarize(data, FTTH);
    expect(ftth.total).toBe(3);
    expect(ftth.byType).toEqual({ [FTTH]: 3 });
    expect(ftth.agencies.map((a) => [a.name, a.total])).toEqual([
      ["NORD", 1],
      ["SUD", 2],
    ]);
    // Users stay listed; visitors without a sale of that offer are not.
    expect(ftth.agencies[0].sellers.map((s) => [s.name, s.total])).toEqual([
      ["SARA ALAMI", 1],
      ["OMAR BENNANI", 0],
    ]);
  });

  it("shows every agency and user at zero when nothing was sold", () => {
    const empty = summarize({ ...data, sales: [] });
    expect(empty.total).toBe(0);
    expect(empty.agencies.map((a) => [a.name, a.total, a.sellers.map((s) => s.name)])).toEqual([
      ["NORD", 0, ["OMAR BENNANI", "SARA ALAMI"]],
      ["SUD", 0, ["LINA CHRAIBI"]],
    ]);
  });
});

describe("timeTable", () => {
  it("counts each agency and its people day by day", () => {
    const table = timeTable(data, "day");
    expect(table.buckets.map((b) => b.from)).toEqual([
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
      "2026-10-05",
      "2026-10-06",
      "2026-10-07",
      "2026-10-08",
      "2026-10-09",
    ]);
    expect(table.buckets.map((b) => b.covered)).toEqual([true, true, true, false, true, true, false, false, true]);
    expect(table.totals).toEqual([3, 1, 1, 0, 3, 1, 0, 0, 1]);
    expect(table.total).toBe(10);

    const [nord, sud] = table.agencies;
    expect(nord).toMatchObject({ agencyId: NORD, name: "NORD", counts: [3, 1, 0, 0, 1, 1, 0, 0, 1], total: 7 });
    expect(sud).toMatchObject({ agencyId: SUD, name: "SUD", counts: [0, 0, 1, 0, 2, 0, 0, 0, 0], total: 3 });
    expect(nord.sellers).toEqual([
      { sellerId: SARA, name: "SARA ALAMI", attached: true, counts: [3, 0, 0, 0, 1, 1, 0, 0, 0], total: 5 },
      { sellerId: OMAR, name: "OMAR BENNANI", attached: true, counts: [0, 0, 0, 0, 0, 0, 0, 0, 0], total: 0 },
      { sellerId: LINA, name: "LINA CHRAIBI", attached: false, counts: [0, 1, 0, 0, 0, 0, 0, 0, 0], total: 1 },
      { sellerId: YANIS, name: "YANIS DRISSI", attached: false, counts: [0, 0, 0, 0, 0, 0, 0, 0, 1], total: 1 },
    ]);
    expect(sud.sellers.map((s) => [s.sellerId, s.name, s.attached, s.total])).toEqual([
      [LINA, "LINA CHRAIBI", true, 2],
      [null, UNKNOWN_SELLER, false, 1],
    ]);
  });

  it("counts by week", () => {
    const table = timeTable(data, "week");
    expect(table.buckets.map((b) => [b.week, b.from, b.to, b.covered])).toEqual([
      [40, "2026-10-01", "2026-10-04", true],
      [41, "2026-10-05", "2026-10-09", true],
    ]);
    expect(table.totals).toEqual([5, 5]);
    expect(table.agencies.map((a) => [a.name, a.counts, a.total])).toEqual([
      ["NORD", [4, 3], 7],
      ["SUD", [1, 2], 3],
    ]);
    expect(table.agencies[0].sellers.map((s) => [s.name, s.counts])).toEqual([
      ["SARA ALAMI", [3, 2]],
      ["OMAR BENNANI", [0, 0]],
      ["LINA CHRAIBI", [1, 0]],
      ["YANIS DRISSI", [0, 1]],
    ]);
  });

  it("keeps a single offer on request", () => {
    const table = timeTable(data, "week", FTTH);
    expect(table.totals).toEqual([0, 3]);
    expect(table.total).toBe(3);
    expect(table.agencies.map((a) => [a.name, a.counts])).toEqual([
      ["NORD", [0, 1]],
      ["SUD", [0, 2]],
    ]);
    expect(table.agencies[0].sellers.map((s) => s.name)).toEqual(["SARA ALAMI", "OMAR BENNANI"]);
  });

  it("ignores a sale dated outside the period", () => {
    const table = timeTable({ ...data, sales: [...sales(1, {}), ...sales(1, { day: "2026-10-10" }), ...sales(1, { day: "2026-09-30" })] }, "day");
    expect(table.total).toBe(1);
    expect(table.agencies[0].total).toBe(1);
  });
});

describe("overTime", () => {
  it("gives one row per agency, in their order", () => {
    const series = overTime(data, "week", "agency");
    expect(series.buckets.map((b) => b.week)).toEqual([40, 41]);
    expect(series.rows).toEqual([
      { id: NORD, name: "NORD", counts: [4, 3], total: 7 },
      { id: SUD, name: "SUD", counts: [1, 2], total: 3 },
    ]);
    expect(series.totals).toEqual([5, 5]);
    expect(series.total).toBe(10);
  });

  it("gives one row per offer, in catalogue order", () => {
    const series = overTime(data, "day", "type");
    expect(series.rows).toEqual([
      { id: PSP, name: "PSP", counts: [3, 1, 1, 0, 1, 0, 0, 0, 0], total: 6 },
      { id: FTTH, name: "FTTH", counts: [0, 0, 0, 0, 2, 1, 0, 0, 0], total: 3 },
      { id: IDAR, name: "IDAR", counts: [0, 0, 0, 0, 0, 0, 0, 0, 1], total: 1 },
    ]);
    expect(series.totals).toEqual([3, 1, 1, 0, 3, 1, 0, 0, 1]);
  });

  it("keeps a single offer on request, with every agency still listed", () => {
    const series = overTime(data, "day", "agency", IDAR);
    expect(series.rows).toEqual([
      { id: NORD, name: "NORD", counts: [0, 0, 0, 0, 0, 0, 0, 0, 1], total: 1 },
      { id: SUD, name: "SUD", counts: [0, 0, 0, 0, 0, 0, 0, 0, 0], total: 0 },
    ]);
    expect(series.total).toBe(1);
  });

  it("carries the days without report", () => {
    expect(overTime(data, "day", "agency").buckets.filter((b) => !b.covered).map((b) => b.from)).toEqual([
      "2026-10-04",
      "2026-10-07",
      "2026-10-08",
    ]);
  });
});

describe("breakdown by forfait", () => {
  const [P49, P99, F20, I199] = [101, 102, 201, 301];
  const [FLEXI, RS, GO99, FIBRE, PROMO, DUO, BOX] = [1, 2, 3, 4, 5, 6, 7];
  const line = (offerId: number, planId: number | null, typeId: number) => ({ offerId, planId, typeId });
  const sold: SalesData = {
    ...data,
    plans: [
      { id: P49, typeId: PSP, name: "49" },
      { id: P99, typeId: PSP, name: "99" },
      { id: F20, typeId: FTTH, name: "20 Mega" },
      { id: I199, typeId: IDAR, name: "IDAR 199" },
    ],
    offers: [
      { id: FLEXI, designation: "Forfait FLEXI 49", typeId: PSP, planId: P49 },
      { id: RS, designation: "Forfait 49 RS", typeId: PSP, planId: P49 },
      { id: GO99, designation: "Forfait 99", typeId: PSP, planId: P99 },
      { id: FIBRE, designation: "Offre FTTH 20", typeId: FTTH, planId: F20 },
      { id: PROMO, designation: "20 Mega promo", typeId: FTTH, planId: F20 },
      { id: DUO, designation: "Idar Duo 199", typeId: IDAR, planId: I199 },
      { id: BOX, designation: "Box sans forfait", typeId: IDAR, planId: null },
    ],
    sales: [
      ...sales(4, line(FLEXI, P49, PSP)),
      ...sales(1, line(RS, P49, PSP)),
      ...sales(2, line(GO99, P99, PSP)),
      ...sales(1, line(FIBRE, F20, FTTH)),
      ...sales(1, line(BOX, null, IDAR)),
      ...sales(3, { agencyId: SUD, sellerId: LINA, ...line(RS, P49, PSP) }),
      ...sales(2, { agencyId: SUD, sellerId: LINA, ...line(PROMO, F20, FTTH) }),
      ...sales(2, { agencyId: SUD, sellerId: LINA, ...line(DUO, I199, IDAR) }),
      // An agency that is not followed is not counted.
      ...sales(5, { agencyId: 99, ...line(FLEXI, P49, PSP) }),
    ],
  };

  it("counts the forfaits, most sold first, each with its désignations", () => {
    expect(breakdown(sold).categories).toEqual([
      {
        key: `p${P49}`,
        name: "PSP 49",
        total: 8,
        lines: [
          { key: `o${RS}`, name: "Forfait 49 RS", total: 4 },
          { key: `o${FLEXI}`, name: "Forfait FLEXI 49", total: 4 },
        ],
      },
      {
        key: `p${F20}`,
        name: "FTTH 20 Mega",
        total: 3,
        lines: [
          { key: `o${PROMO}`, name: "20 Mega promo", total: 2 },
          { key: `o${FIBRE}`, name: "Offre FTTH 20", total: 1 },
        ],
      },
      // "IDAR 199" already names its offer.
      { key: `p${I199}`, name: "IDAR 199", total: 2, lines: [{ key: `o${DUO}`, name: "Idar Duo 199", total: 2 }] },
      { key: `p${P99}`, name: "PSP 99", total: 2, lines: [{ key: `o${GO99}`, name: "Forfait 99", total: 2 }] },
      // A line without forfait counts under its offer.
      { key: `t${IDAR}`, name: "IDAR", total: 1, lines: [{ key: `o${BOX}`, name: "Box sans forfait", total: 1 }] },
    ]);
  });

  it("gives each agency its sales by forfait and by désignation, in the same order", () => {
    expect(breakdown(sold).agencies).toEqual([
      { agencyId: NORD, name: "NORD", total: 9, counts: [5, 1, 0, 2, 1], lines: [[1, 4], [0, 1], [0], [2], [1]] },
      { agencyId: SUD, name: "SUD", total: 7, counts: [3, 2, 2, 0, 0], lines: [[3, 0], [2, 0], [2], [0], [0]] },
    ]);
  });

  it("keeps one offer, whose forfaits then go by their own name", () => {
    const psp = breakdown(sold, PSP);
    expect(psp.categories.map((c) => [c.name, c.total])).toEqual([
      ["49", 8],
      ["99", 2],
    ]);
    expect(psp.agencies.map((a) => [a.name, a.counts, a.total])).toEqual([
      ["NORD", [5, 2], 7],
      ["SUD", [3, 0], 3],
    ]);
    expect(breakdown(sold, IDAR).categories.map((c) => c.name)).toEqual(["IDAR 199", "Sans forfait"]);
  });

  it("lists every désignation sold in each agency, with its offer and its forfait", () => {
    expect(designationCounts(sold).map((c) => [c.agency, c.type, c.plan, c.designation, c.sales])).toEqual([
      ["NORD", "PSP", "49", "Forfait FLEXI 49", 4],
      ["NORD", "PSP", "49", "Forfait 49 RS", 1],
      ["NORD", "PSP", "99", "Forfait 99", 2],
      ["NORD", "FTTH", "20 Mega", "Offre FTTH 20", 1],
      ["NORD", "IDAR", null, "Box sans forfait", 1],
      ["SUD", "PSP", "49", "Forfait 49 RS", 3],
      ["SUD", "FTTH", "20 Mega", "20 Mega promo", 2],
      ["SUD", "IDAR", "IDAR 199", "Idar Duo 199", 2],
    ]);
    expect(designationCounts(sold, FTTH).map((c) => c.designation)).toEqual(["Offre FTTH 20", "20 Mega promo"]);
  });

  it("leaves some offers out altogether", () => {
    const without = withoutTypes(sold, new Set([IDAR]));
    expect(without.types.map((t) => t.name)).toEqual(["PSP", "FTTH"]);
    expect(without.plans.map((p) => p.name)).toEqual(["49", "99", "20 Mega"]);
    expect(without.offers).toHaveLength(5);
    expect(breakdown(without).categories.map((c) => c.name)).toEqual(["PSP 49", "FTTH 20 Mega", "PSP 99"]);
    expect(summarize(without).total).toBe(13);
    expect(withoutTypes(sold, new Set())).toBe(sold);
  });
});
