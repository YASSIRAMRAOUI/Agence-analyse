import { describe, expect, it } from "vitest";
import type { ObjectivesView } from "@/features/dashboard/view";
import type { Sale, SalesData } from "@/features/sales/queries";
import { PACE_EXCEL_COLORS } from "@/features/tracking/status";
import { LINE_FILLS, MUTED_COLOR, type ExcelCell, type ExcelRow } from "@/lib/excel";
import { compareTeams, comparisonObjectiveRows, comparisonRows, type ComparedTeam } from "./compare";

const [PSP49, IDAR] = [-1, 3];

function data(counts: Record<number, number>): SalesData {
  const sales: Sale[] = Object.entries(counts).flatMap(([typeId, n]) =>
    Array.from({ length: n }, () => ({ day: "2026-11-03", agencyId: -1, sellerId: 1, typeId: Number(typeId), planId: null, offerId: 0 })),
  );
  return {
    range: { from: "2026-11-01", to: "2026-11-10" },
    agencies: [{ id: -1, code: null, name: "PDV EST" }],
    types: [
      { id: PSP49, name: "PSP49" },
      { id: IDAR, name: "IDAR" },
    ],
    plans: [],
    offers: [],
    sellers: [],
    sales,
    unknownOffers: [],
    coveredDays: ["2026-11-03"],
  };
}

function objectives(realised: number, objective: number, projectedRate: number): ObjectivesView {
  return {
    worked: 6,
    workingDays: 25,
    columns: [
      { key: "i1", name: "PSP", main: true, counted: true },
      { key: "i2", name: "FLEXI", main: false, counted: true },
    ],
    agencies: [],
    total: { key: "total", name: "Total", cells: [{ realised, objective, projectedRate }, { realised: 0, objective: 1, projectedRate: 0 }] },
  };
}

const team = (key: string, name: string, mine: boolean, people: number, counts: Record<number, number>, objective: ObjectivesView | null = null): ComparedTeam => ({
  key,
  name,
  mine,
  people,
  missing: 0,
  data: data(counts),
  objectives: objective,
});

describe("compareTeams", () => {
  const comparison = compareTeams([
    team("a", "MOI", true, 4, { [PSP49]: 8, [IDAR]: 2 }, objectives(10, 40, 1.05)),
    team("b", "KARIM SUP", false, 5, { [PSP49]: 12, [IDAR]: 0 }, objectives(12, 60, 0.7)),
    team("c", "LEILA SUP", false, 2, { [PSP49]: 3, [IDAR]: 2 }),
  ]);

  it("counts each team's sales by forfait, in total and per person", () => {
    expect(comparison.columns.map((c) => c.label)).toEqual(["PSP49", "IDAR", "Total", "Par personne"]);
    expect(comparison.lines.map((l) => [l.name, ...l.values])).toEqual([
      ["MOI", 8, 2, 10, 2.5],
      ["KARIM SUP", 12, 0, 12, 2.4],
      ["LEILA SUP", 3, 2, 5, 2.5],
    ]);
  });

  it("marks the highest and the lowest of each column, not a column where every team is level", () => {
    expect(comparison.lines.map((l) => l.standings)).toEqual([
      [null, "high", null, "high"],
      ["high", "low", "high", "low"],
      ["low", "high", "low", "high"],
    ]);
    expect(compareTeams([team("a", "A", true, 1, { [PSP49]: 1 }), team("b", "B", false, 1, { [PSP49]: 1 })]).lines[0].standings).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it("gives every other team its gap with the user's", () => {
    expect(comparison.lines.map((l) => l.versusMine)).toEqual([
      [null, null, null, null],
      [4, -2, 2, expect.closeTo(-0.1)],
      [-5, 0, -5, 0],
    ]);
    // Without the user's team in the file, there is nothing to compare with.
    expect(compareTeams([team("b", "B", false, 1, { [PSP49]: 1 })]).lines[0].versusMine).toEqual([null, null, null, null]);
  });

  it("puts the teams' main objectives side by side", () => {
    expect(comparison.objectives).toEqual({
      columns: ["PSP"],
      lines: [
        { key: "a", name: "MOI", mine: true, cells: [{ realised: 10, objective: 40, projectedRate: 1.05 }] },
        { key: "b", name: "KARIM SUP", mine: false, cells: [{ realised: 12, objective: 60, projectedRate: 0.7 }] },
        { key: "c", name: "LEILA SUP", mine: false, cells: [null] },
      ],
    });
    expect(compareTeams([team("c", "C", false, 1, {})]).objectives).toBeNull();
  });

  it("exports both tables as sheets, coloured like the screen", () => {
    const rows = comparisonRows(comparison);
    const values = (row: ExcelRow) => row.map((cell) => (typeof cell === "object" && cell !== null && !(cell instanceof Date) ? cell.value : cell));
    expect(rows[0]).toEqual(["Équipe", "Personnes", "PSP49", "IDAR", "Total", "Par personne", "Écart PSP49", "Écart IDAR", "Écart Total", "Écart Par personne"]);
    expect(values(rows[1])).toEqual(["MOI (moi)", 4, 8, 2, 10, 2.5, null, null, null, null]);
    expect(values(rows[2])).toEqual(["KARIM SUP", 5, 12, 0, 12, 2.4, 4, -2, 2, -0.1]);
    // The user's line on the tint of a summary line; the highest of a column in green, the lowest in red.
    expect(rows[1].every((cell) => (cell as ExcelCell).fill != null)).toBe(true);
    expect(rows[1][0]).toMatchObject({ fill: LINE_FILLS.group, bold: true });
    expect(rows[2][2]).toMatchObject({ value: 12, ...PACE_EXCEL_COLORS.good, bold: true });
    expect(rows[2][3]).toMatchObject({ value: 0, ...PACE_EXCEL_COLORS.critical, bold: true });
    expect(rows[2][5]).toMatchObject({ value: 2.4, format: "0.0", ...PACE_EXCEL_COLORS.critical });
    // A gap is grey, even at zero; a team neither highest nor lowest has no colour.
    expect(rows[3][7]).toEqual({ value: 0, format: "+0;-0;0", color: MUTED_COLOR });
    expect(rows[2][9]).toMatchObject({ value: -0.1, format: "+0.0;-0.0;0" });
    expect(rows[2][4 + 4]).toMatchObject({ value: 2, color: MUTED_COLOR });
    expect(compareTeams([team("a", "A", true, 1, { [PSP49]: 1 }), team("b", "B", false, 1, { [PSP49]: 1 })]).lines[1].standings[0]).toBeNull();

    const objectiveRows = comparisonObjectiveRows(comparison.objectives!);
    expect(values(objectiveRows[1])).toEqual(["MOI (moi)", 10, 40, 1.05]);
    // The projected rate in the colour of its status, as in the app.
    expect(objectiveRows[1][3]).toMatchObject({ format: "0%", ...PACE_EXCEL_COLORS.good });
    expect(objectiveRows[2][3]).toMatchObject({ value: 0.7, ...PACE_EXCEL_COLORS.serious });
    expect(objectiveRows[3][3]).not.toHaveProperty("fill");
  });
});
