import readXlsxFile from "read-excel-file/node";
import { describe, expect, it } from "vitest";
import writeExcelFile from "write-excel-file/node";
import { columnWidths, LINE_FILLS, sheetCells, sheetName, summaryLine, ZERO_COLOR, type ExcelSheet } from "./excel";

const sheet: ExcelSheet = {
  name: "Par forfait",
  rows: [
    ["Agence", "Utilisateur", "PSP", "TRO prévu"],
    [{ value: "NORD", bold: true }, null, { value: 12, bold: true }, { value: 0.875, format: "0%" }],
    ["NORD", "SARA ALAMI", 0, undefined],
    ["Total", "", 12, null],
  ],
};

describe("sheetName", () => {
  it("keeps a name Excel accepts", () => {
    expect(sheetName("Par forfait")).toBe("Par forfait");
    expect(sheetName("import_12_2026-10-01")).toBe("import_12_2026-10-01");
    expect(sheetName("Ventes: 01/10 [NORD]*?")).toBe("Ventes 01 10 NORD");
    expect(sheetName("x".repeat(40))).toHaveLength(31);
    expect(sheetName(" : ")).toBe("Feuille");
  });
});

describe("columnWidths", () => {
  it("fits each column to what it holds, within bounds", () => {
    // The longest content plus a margin: "Utilisateur" is 11 characters.
    expect(columnWidths(sheet.rows)).toEqual([8, 13, 8, 11]);
    expect(columnWidths([["x".repeat(200)], [{ value: "abcdefgh" }]])).toEqual([60]);
    // A date takes the room of "dd/mm/yyyy".
    expect(columnWidths([["Date"], [new Date("2026-10-09T00:00:00Z")]])).toEqual([12]);
    expect(columnWidths([])).toEqual([]);
  });
});

describe("sheetCells", () => {
  it("writes a bold header, real numbers and empty cells", () => {
    const cells = sheetCells(sheet);
    expect(cells[0][0]).toMatchObject({ value: "Agence", type: String, fontWeight: "bold" });
    expect(cells[1][0]).toMatchObject({ value: "NORD", fontWeight: "bold" });
    expect(cells[1][2]).toMatchObject({ value: 12, type: Number, fontWeight: "bold" });
    expect(cells[1][3]).toMatchObject({ value: 0.875, type: Number, format: "0%" });
    // A zero is a value, in red as in the app; a blank has no value, only its borders.
    expect(cells[2][2]).toMatchObject({ value: 0, type: Number, textColor: ZERO_COLOR });
    expect(cells[2][2]).not.toHaveProperty("fontWeight");
    expect(cells[1][2]).not.toHaveProperty("textColor");
    for (const blank of [cells[1][1], cells[2][3], cells[3][1]]) {
      expect(blank).not.toHaveProperty("value");
      expect(blank).toMatchObject({ borderStyle: "thin" });
    }
  });

  it("colours the table so that it reads at a glance", () => {
    const cells = sheetCells(sheet);
    // A navy header, white text.
    expect(cells[0].every((c) => c?.backgroundColor === "#1E2A78" && c.textColor === "#FFFFFF")).toBe(true);
    // Every other line shaded, across the whole table, blanks included.
    expect(cells[1][0]).not.toHaveProperty("backgroundColor");
    expect(cells[2].every((c) => c?.backgroundColor === "#F4F6F9")).toBe(true);
    // A short row is filled up to the width of the table.
    const ragged = sheetCells({ name: "x", rows: [["A", "B", "C"], ["a"]] });
    expect(ragged[1]).toHaveLength(3);
  });

  it("keeps the colours given to a cell", () => {
    const cells = sheetCells({ name: "Couleurs", rows: [["TRO"], [{ value: 0, color: "#0CA30C", fill: "#E2F5E2" }]] });
    expect(cells[1][0]).toMatchObject({ value: 0, textColor: "#0CA30C", backgroundColor: "#E2F5E2" });
  });

  it("picks out agency and total lines, bold on their tint, without hiding a status colour", () => {
    const line = summaryLine("group", ["NORD", null, 3, { value: 0.5, fill: "#F8E0E0" }]);
    expect(line).toEqual([
      { value: "NORD", bold: true, fill: LINE_FILLS.group },
      { value: null, bold: true, fill: LINE_FILLS.group },
      { value: 3, bold: true, fill: LINE_FILLS.group },
      { value: 0.5, bold: true, fill: "#F8E0E0" },
    ]);
    expect(summaryLine("total", ["Total"])[0]).toMatchObject({ fill: LINE_FILLS.total });
  });

  it("writes a calendar day as a date, not as text", async () => {
    const day = new Date("2026-10-09T00:00:00Z");
    const cells = sheetCells({ name: "Dates", rows: [["Date"], [day]] });
    expect(cells[1][0]).toMatchObject({ value: day, type: Date, format: "dd/mm/yyyy" });
    const buffer = await writeExcelFile(cells).toBuffer();
    const [read] = (await readXlsxFile(buffer)) as unknown as { data: unknown[][] }[];
    expect(read.data[1][0]).toBeInstanceOf(Date);
    expect((read.data[1][0] as Date).toISOString()).toBe("2026-10-09T00:00:00.000Z");
  });

  it("produces a workbook that reads back with the same values", async () => {
    const buffer = await writeExcelFile(sheetCells(sheet), { sheet: sheetName(sheet.name) }).toBuffer();
    const [read] = (await readXlsxFile(buffer)) as unknown as { sheet: string; data: unknown[][] }[];
    expect(read.sheet).toBe("Par forfait");
    expect(read.data).toEqual([
      ["Agence", "Utilisateur", "PSP", "TRO prévu"],
      ["NORD", null, 12, 0.875],
      ["NORD", "SARA ALAMI", 0, null],
      ["Total", null, 12, null],
    ]);
  });
});
