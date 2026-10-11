import { describe, expect, it } from "vitest";
import { DEFAULT_WEEKLY_OFF, monthProgress, type CalendarConfig } from "./calendar";
import { computeTracking, measure, monthAgencyBySeller, type OrderFact, type TrackingInput } from "./compute";
import { leadColumns, measureOf, reportColumns } from "./export";
import { paceStatus } from "./status";

const calendar: CalendarConfig = { weeklyOff: DEFAULT_WEEKLY_OFF, holidays: new Set() };
// October 2026 with data up to the 9th: 8 working days worked out of 27, 19 remaining.
const progress = monthProgress("2026-10-01", "2026-10-09", calendar);

const [PSP, IDAR, FTTH] = [1, 2, 3];
const [P49, P99] = [10, 11];
const [NORD, SUD, EST, ELSEWHERE] = [1, 2, 3, 99];
const [ALAMI, BENNANI, CHRAIBI, DRISSI, EL_FASSI, FILALI] = [1, 2, 3, 4, 5, 6];
const IND = { psp: 1, flexi: 2, idar: 3, ftth: 4, bir: 5 };

function sales(n: number, fact: Partial<OrderFact>): OrderFact[] {
  return Array.from({ length: n }, () => ({
    agencyId: NORD,
    sellerId: ALAMI,
    day: "2026-10-05",
    orderType: "Acquisition",
    migrationType: "-",
    offer: "Forfait 49",
    productTypeId: PSP,
    planId: P49,
    ...fact,
  }));
}

const input: TrackingInput = {
  progress,
  calendar,
  indicators: [
    { id: IND.psp, name: "PSP", rule: { productTypeIds: [PSP], migrationTypes: { mode: "include", values: ["-"] } }, derivedFromId: null, derivedPercent: null, isMain: true, inHome: false, sortOrder: 10 },
    { id: IND.flexi, name: "FLEXI", rule: { productTypeIds: [PSP], plans: { mode: "include", ids: [P49] }, migrationTypes: { mode: "include", values: ["-"] } }, derivedFromId: IND.psp, derivedPercent: 85, isMain: false, inHome: false, sortOrder: 20 },
    { id: IND.idar, name: "I-DAR", rule: { productTypeIds: [IDAR] }, derivedFromId: null, derivedPercent: null, isMain: true, inHome: true, sortOrder: 30 },
    { id: IND.ftth, name: "FTTH", rule: { productTypeIds: [FTTH] }, derivedFromId: null, derivedPercent: null, isMain: true, inHome: true, sortOrder: 40 },
    { id: IND.bir, name: "BIR", rule: null, derivedFromId: null, derivedPercent: null, isMain: false, inHome: false, sortOrder: 50 },
  ],
  agencies: [
    { id: SUD, code: "S1", name: "SUD" },
    { id: NORD, code: "N1", name: "NORD" },
    { id: EST, code: "E1", name: "EST" },
  ],
  sellers: [
    { id: ALAMI, name: "ALAMI SARA", agencyId: NORD, isActive: true },
    { id: BENNANI, name: "BENNANI OMAR", agencyId: NORD, isActive: true },
    { id: CHRAIBI, name: "CHRAIBI LINA", agencyId: SUD, isActive: true },
    { id: DRISSI, name: "DRISSI YANIS", agencyId: null, isActive: true },
    { id: EL_FASSI, name: "EL FASSI NORA", agencyId: ELSEWHERE, isActive: true },
    { id: FILALI, name: "FILALI ADAM", agencyId: NORD, isActive: true },
  ],
  objectives: [
    { sellerId: ALAMI, indicatorId: IND.psp, agencyId: NORD, value: 100 },
    { sellerId: ALAMI, indicatorId: IND.idar, agencyId: NORD, value: 10 },
    { sellerId: ALAMI, indicatorId: IND.bir, agencyId: NORD, value: 2 },
    { sellerId: BENNANI, indicatorId: IND.psp, agencyId: NORD, value: 50 },
    { sellerId: CHRAIBI, indicatorId: IND.psp, agencyId: SUD, value: 80 },
    { sellerId: CHRAIBI, indicatorId: IND.ftth, agencyId: SUD, value: 5 },
  ],
  facts: [
    ...sales(10, {}),
    ...sales(2, { planId: P99, offer: "Forfait 99", day: "2026-10-06" }),
    ...sales(3, { agencyId: SUD }),
    ...sales(1, { agencyId: ELSEWHERE }),
    ...sales(1, { productTypeId: IDAR, planId: null, offer: "Idar" }),
    ...sales(4, { sellerId: CHRAIBI, agencyId: SUD }),
    ...sales(1, { sellerId: CHRAIBI, agencyId: SUD, productTypeId: FTTH, planId: null, offer: "Fibre", day: "2026-10-04" }),
    ...sales(2, { sellerId: DRISSI }),
    ...sales(1, { sellerId: EL_FASSI, agencyId: SUD }),
    ...sales(1, { sellerId: null }),
    // Not counted anywhere: a migration the PSP rule leaves out, and offers without family.
    ...sales(1, { orderType: "Migration", migrationType: "Migration Postpayé Postpayé" }),
    ...sales(2, { productTypeId: null, planId: null, offer: "Offre inconnue" }),
    ...sales(1, { productTypeId: null, planId: null, offer: null }),
  ],
  productTypes: [
    { id: PSP, name: "PSP", sortOrder: 10 },
    { id: IDAR, name: "IDAR", sortOrder: 20 },
    { id: FTTH, name: "FTTH", sortOrder: 30 },
  ],
  plans: [
    { id: P99, productTypeId: PSP, name: "99", sortOrder: 99 },
    { id: P49, productTypeId: PSP, name: "49", sortOrder: 49 },
  ],
};

const report = computeTracking(input);
const agency = (name: string) => report.agencies.find((a) => a.name === name)!;
const seller = (agencyName: string, name: string) => agency(agencyName).sellers.find((s) => s.name === name)!;

describe("measure", () => {
  it("computes the figures of the Excel follow-up", () => {
    // Objectif 166, réalisé 22, T.E 8/27 → RAF 7,58 / jour, atterrissage 74,25, TRO prévu 44,7 %.
    const m = measure(166, 22, progress);
    expect(m.rate).toBeCloseTo(22 / 166);
    expect(m.landing).toBeCloseTo(74.25);
    expect(m.projectedRate).toBeCloseTo(0.4473, 4);
    expect(m.dailyRequired).toBeCloseTo(7.5789, 4);
  });

  it("has no rate without objective and no landing before the first worked day", () => {
    expect(measure(null, 5, progress)).toMatchObject({ rate: null, projectedRate: null, dailyRequired: null });
    expect(measure(0, 5, progress)).toMatchObject({ rate: null, projectedRate: null });
    const notStarted = monthProgress("2026-10-01", null, calendar);
    expect(measure(100, 0, notStarted)).toMatchObject({ landing: null, projectedRate: null });
    const finished = monthProgress("2026-10-01", "2026-10-31", calendar);
    expect(measure(100, 90, finished)).toMatchObject({ landing: 90, dailyRequired: null });
  });

  it("reads exactly 100 % for a seller exactly on pace", () => {
    // 8 sales in 8 worked days out of 27, for an objective of 27, 54 or 81.
    for (const k of [1, 2, 3]) expect(measure(27 * k, 8 * k, progress).projectedRate).toBe(1);
    // 80 % of the pace: 32 sales for an objective of 135.
    expect(measure(135, 32, progress).projectedRate).toBe(0.8);
  });

  it("needs nothing more once the objective is reached", () => {
    expect(measure(10, 12, progress).dailyRequired).toBeLessThan(0);
    expect(measure(0, 3, progress).dailyRequired).toBeNull();
  });
});

describe("monthAgencyBySeller", () => {
  it("takes the agency of the oldest objective row, whatever the order of the rows", () => {
    const rows = [
      { id: 9, sellerId: 1, agencyId: 20 },
      { id: 4, sellerId: 1, agencyId: null },
      { id: 5, sellerId: 1, agencyId: 10 },
      { id: 7, sellerId: 2, agencyId: null },
    ];
    expect(monthAgencyBySeller(rows)).toEqual(new Map([[1, 10]]));
    expect(monthAgencyBySeller([...rows].reverse())).toEqual(new Map([[1, 10]]));
  });
});

describe("computeTracking", () => {
  it("counts an agency's sales at its point of sale, whoever sold", () => {
    expect(report.agencies.map((a) => a.name)).toEqual(["EST", "NORD", "SUD"]);
    // NORD: ALAMI 12 + DRISSI 2 + unknown seller 1.
    expect(agency("NORD").byIndicator[IND.psp]).toMatchObject({ objective: 150, realised: 15 });
    // SUD: ALAMI 3 + CHRAIBI 4 + EL FASSI 1.
    expect(agency("SUD").byIndicator[IND.psp]).toMatchObject({ objective: 80, realised: 8 });
    expect(agency("EST").byIndicator[IND.psp]).toMatchObject({ objective: null, realised: 0 });
  });

  it("counts a seller's sales wherever they were made", () => {
    const alami = seller("NORD", "ALAMI SARA");
    expect(alami.kind).toBe("member");
    expect(alami.byIndicator[IND.psp]).toMatchObject({ objective: 100, realised: 16 });
    expect(alami.elsewhere).toEqual({ [IND.psp]: 4, [IND.flexi]: 4 });
    expect(seller("NORD", "BENNANI OMAR").byIndicator[IND.psp]).toMatchObject({ objective: 50, realised: 0 });
  });

  it("lists sellers of other agencies and unattached sellers under the agency where they sold", () => {
    expect(agency("NORD").sellers.map((s) => [s.name, s.kind])).toEqual([
      ["ALAMI SARA", "member"],
      ["BENNANI OMAR", "member"],
      ["FILALI ADAM", "member"],
      ["DRISSI YANIS", "unassigned"],
      ["Vendeur non renseigné", "unassigned"],
    ]);
    expect(agency("SUD").sellers.map((s) => [s.name, s.kind, s.homeAgencyName])).toEqual([
      ["CHRAIBI LINA", "member", null],
      ["ALAMI SARA", "visitor", "NORD"],
      ["EL FASSI NORA", "visitor", null],
    ]);
    expect(seller("SUD", "ALAMI SARA").byIndicator[IND.psp]).toMatchObject({ objective: null, realised: 3 });
  });

  it("derives objectives from another indicator and keeps objective-only indicators", () => {
    const alami = seller("NORD", "ALAMI SARA");
    expect(alami.byIndicator[IND.flexi]).toMatchObject({ objective: 85, realised: 14 });
    expect(alami.byIndicator[IND.bir]).toMatchObject({ objective: 2, realised: 0 });
    expect(agency("NORD").byIndicator[IND.flexi].objective).toBeCloseTo(127.5);
    expect(report.indicators.map((i) => [i.name, i.tracked])).toEqual([
      ["PSP", true],
      ["FLEXI", true],
      ["I-DAR", true],
      ["FTTH", true],
      ["BIR", false],
    ]);
  });

  it("totals the perimeter and its HOME indicators", () => {
    expect(report.total.byIndicator[IND.psp]).toMatchObject({ objective: 230, realised: 23 });
    expect(report.total.byIndicator[IND.psp].landing).toBeCloseTo(23 / (8 / 27));
    expect(report.hasHome).toBe(true);
    expect(report.total.home).toMatchObject({ objective: 15, realised: 2 });
    expect(agency("NORD").home).toMatchObject({ objective: 10, realised: 1 });
    // 25 orders are counted by an indicator; of the 4 others, 3 have an offer without family.
    expect(report.orders).toEqual({ total: 29, counted: 25, unclassified: 3 });
  });

  it("compares the total to objectives on the agencies that have one", () => {
    // EST has no objective: give it sales, they add to the volume but not to the rates.
    const wider = computeTracking({ ...input, facts: [...input.facts, ...sales(40, { agencyId: EST, sellerId: null })] });
    const psp = wider.total.byIndicator[IND.psp];
    expect(psp).toMatchObject({ objective: 230, realised: 63 });
    expect(psp.rate).toBeCloseTo(23 / 230);
    expect(psp.landing).toBeCloseTo((63 * 27) / 8);
    expect(psp.projectedRate).toBeCloseTo((23 * 27) / (8 * 230));
    expect(psp.dailyRequired).toBeCloseTo((230 - 23) / 19);
    expect(wider.coverage).toEqual({ agencies: 3, withObjectives: 2 });
    expect(report.coverage).toEqual({ agencies: 3, withObjectives: 2 });
  });

  it("counts a missing objective as zero inside an agency that has objectives", () => {
    // NORD has objectives, but none for FTTH: its FTTH sales are compared all the same (ratio of sums).
    const fibre = computeTracking({
      ...input,
      facts: [...input.facts, ...sales(9, { productTypeId: FTTH, planId: null, offer: "Fibre" })],
    });
    const ftth = fibre.total.byIndicator[IND.ftth];
    expect(ftth).toMatchObject({ objective: 5, realised: 10 });
    expect(ftth.rate).toBe(2);
    expect(ftth.projectedRate).toBeCloseTo((10 * 27) / (8 * 5));
    expect(fibre.coverage).toEqual({ agencies: 3, withObjectives: 2 });
  });

  it("reads an objective of zero like no objective", () => {
    const zero = computeTracking({
      ...input,
      objectives: input.objectives.map((o) => (o.sellerId === CHRAIBI ? { ...o, value: 0 } : o)),
    });
    const sud = zero.agencies.find((a) => a.name === "SUD")!;
    expect(sud.byIndicator[IND.psp]).toMatchObject({ objective: 0, rate: null, projectedRate: null, dailyRequired: null });
    // SUD no longer has anything to be compared to: the total's rates are NORD's.
    expect(zero.coverage).toEqual({ agencies: 3, withObjectives: 1 });
    expect(zero.total.byIndicator[IND.psp]).toMatchObject({ objective: 150, realised: 23 });
    expect(zero.total.byIndicator[IND.psp].rate).toBeCloseTo(15 / 150);
  });

  it("gives the sales of each day up to the last day with data", () => {
    expect(report.days).toHaveLength(31);
    expect(report.days.filter((d) => !d.working).map((d) => d.day)).toEqual(["2026-10-04", "2026-10-11", "2026-10-18", "2026-10-25"]);
    expect(report.daily.map((d) => d.day)).toEqual(["01", "02", "03", "04", "05", "06", "07", "08", "09"].map((d) => `2026-10-${d}`));
    const byDay = Object.fromEntries(report.daily.map((d) => [d.day.slice(8), d]));
    expect(byDay["05"].counts[IND.psp]).toBe(21);
    expect(byDay["06"].counts[IND.psp]).toBe(2);
    expect(byDay["04"]).toMatchObject({ working: false, covered: true, home: 1 });
    expect(byDay["01"].counts[IND.psp]).toBe(0);
  });

  it("breaks each indicator down by plan, agency and seller", () => {
    const mix = report.mix.find((m) => m.indicatorId === IND.psp)!;
    expect(mix.columns.map((c) => c.label)).toEqual(["49", "99"]);
    expect(mix.totals).toEqual({ counts: [21, 2], total: 23 });
    const nord = mix.agencies.find((a) => a.name === "NORD")!;
    expect(nord).toMatchObject({ counts: [13, 2], total: 15 });
    expect(nord.sellers.map((s) => [s.name, s.counts])).toEqual([
      ["ALAMI SARA", [10, 2]],
      ["DRISSI YANIS", [2, 0]],
      ["Vendeur non renseigné", [1, 0]],
    ]);
    // Offers without plan share one column.
    const idar = report.mix.find((m) => m.indicatorId === IND.idar)!;
    expect(idar.columns).toEqual([{ planId: null, label: "Sans forfait" }]);
    expect(report.mix.map((m) => m.indicatorId)).toEqual([IND.psp, IND.flexi, IND.idar, IND.ftth]);
  });

  it("reports what keeps orders or sellers out of the figures", () => {
    expect(report.issues.unclassifiedOffers).toEqual([
      { offer: "Offre inconnue", orders: 2 },
      { offer: null, orders: 1 },
    ]);
    // Orders, not indicator hits: a 49 dh PSP sale counts for PSP and FLEXI but is one order.
    expect(report.issues.unassignedSellers.map((s) => [s.name, s.orders])).toEqual([
      ["DRISSI YANIS", 2],
      ["Vendeur non renseigné", 1],
    ]);
    expect(report.issues.uncoveredDays).toEqual([]);
    expect(report.issues.sellersWithoutObjective).toEqual([{ sellerId: FILALI, name: "FILALI ADAM", agencyName: "NORD" }]);
    expect(report.issues.agenciesWithoutSeller).toEqual([{ agencyId: EST, name: "EST" }]);
  });

  it("places a seller under the agency of their objectives for the month", () => {
    const moved = computeTracking({
      ...input,
      sellers: input.sellers.map((s) => (s.id === CHRAIBI ? { ...s, agencyId: NORD, isActive: false } : s)),
    });
    const sud = moved.agencies.find((a) => a.name === "SUD")!;
    expect(sud.sellers.find((s) => s.name === "CHRAIBI LINA")?.kind).toBe("member");
    expect(sud.byIndicator[IND.psp].objective).toBe(80);
  });

  it("flags the working days without imported report", () => {
    const covered = new Set(["2026-10-01", "2026-10-02", "2026-10-04", "2026-10-09"]);
    const partial = computeTracking({ ...input, coveredDays: covered });
    // Sunday the 4th is not a working day; the 3rd and the 5th to the 8th have no report.
    expect(partial.issues.uncoveredDays).toEqual(["2026-10-03", "2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08"]);
    expect(partial.daily.filter((d) => !d.covered).map((d) => d.day.slice(8))).toEqual(["03", "05", "06", "07", "08"]);
    // The pace is unchanged: missing days are reported, not hidden.
    expect(partial.progress.worked).toBe(8);
  });

  it("raises no alert for an agency that is no longer followed", () => {
    const closed = computeTracking({
      ...input,
      agencies: input.agencies.map((a) => ({ ...a, isActive: a.id !== EST && a.id !== NORD })),
    });
    expect(closed.issues.agenciesWithoutSeller).toEqual([]);
    expect(closed.issues.sellersWithoutObjective).toEqual([]);
    // Its figures stay in the total.
    expect(closed.total.byIndicator[IND.psp]).toMatchObject({ objective: 230, realised: 23 });
  });

  it("leaves objective-only indicators out of the HOME total", () => {
    const withBirInHome = computeTracking({
      ...input,
      indicators: input.indicators.map((i) => (i.id === IND.bir ? { ...i, inHome: true } : i)),
    });
    expect(withBirInHome.total.home).toMatchObject({ objective: 15, realised: 2 });
    const none = computeTracking({ ...input, indicators: input.indicators.map((i) => ({ ...i, inHome: i.id === IND.bir })) });
    expect(none.hasHome).toBe(false);
    expect(none.total.home).toBeNull();
  });

  it("names the family of a plan when an indicator spans several families", () => {
    const P349 = 20;
    const both = computeTracking({
      ...input,
      indicators: [{ ...input.indicators[2], rule: { productTypeIds: [IDAR, FTTH] } }],
      plans: [
        { id: P349, productTypeId: IDAR, name: "349", sortOrder: 349 },
        { id: P349 + 1, productTypeId: FTTH, name: "349", sortOrder: 349 },
      ],
      facts: [
        ...sales(2, { productTypeId: IDAR, planId: P349, offer: "Idar 349" }),
        ...sales(1, { productTypeId: FTTH, planId: P349 + 1, offer: "Fibre 349" }),
      ],
    });
    expect(both.mix[0].columns.map((c) => c.label)).toEqual(["IDAR · 349", "FTTH · 349"]);
    expect(both.mix[0].totals).toEqual({ counts: [2, 1], total: 3 });
  });

  it("handles a month without data", () => {
    const empty = computeTracking({ ...input, progress: monthProgress("2026-10-01", null, calendar), facts: [] });
    expect(empty.daily).toEqual([]);
    expect(empty.total.byIndicator[IND.psp]).toMatchObject({ objective: 230, realised: 0, landing: null, projectedRate: null });
    expect(empty.mix.every((m) => m.totals.total === 0)).toBe(true);
  });
});

describe("exports", () => {
  it("lists the tracked indicators, main ones on request, then HOME", () => {
    expect(reportColumns(report).map((c) => c.name)).toEqual(["PSP", "FLEXI", "I-DAR", "FTTH", "HOME"]);
    expect(reportColumns(report, { mainOnly: true }).map((c) => c.name)).toEqual(["PSP", "I-DAR", "FTTH", "HOME"]);
    expect(measureOf(report.total, { id: null, name: "HOME", tracked: true })).toBe(report.total.home);
    expect(reportColumns(report, { withObjectiveOnly: true }).at(-1)).toEqual({ id: IND.bir, name: "BIR", tracked: false });
  });

  it("keeps a main indicator that has no counting rule, as an untracked column", () => {
    const uncounted = computeTracking({ ...input, indicators: input.indicators.map((i) => (i.id === IND.ftth ? { ...i, rule: null } : i)) });
    expect(leadColumns(uncounted).map((c) => [c.name, c.tracked])).toEqual([
      ["PSP", true],
      ["I-DAR", true],
      ["HOME", true],
      ["FTTH", false],
    ]);
  });

  it("leads with the main indicators, or with every tracked one when none is main", () => {
    expect(leadColumns(report).map((c) => c.name)).toEqual(["PSP", "I-DAR", "FTTH", "HOME"]);
    const noMain = computeTracking({ ...input, indicators: input.indicators.map((i) => ({ ...i, isMain: false, inHome: false })) });
    expect(leadColumns(noMain).map((c) => c.name)).toEqual(["PSP", "FLEXI", "I-DAR", "FTTH"]);
  });
});

describe("paceStatus", () => {
  it("reads a projected rate with the thresholds of the Excel sheet", () => {
    expect([1.2, 1, 0.99, 0.8, 0.79, 0.6, 0.59, 0].map(paceStatus)).toEqual([
      "good", "good", "warning", "warning", "serious", "serious", "critical", "critical",
    ]);
    expect(paceStatus(null)).toBeNull();
  });
});
