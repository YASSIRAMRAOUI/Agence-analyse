/**
 * Excel workbooks (.xlsx) saved from the browser: one sheet, a bold header that
 * stays in view, real numbers, zeros in red as in the app.
 */

/** A `Date` is a calendar day, taken at midnight UTC. */
export type ExcelValue = string | number | Date | null | undefined;

export interface ExcelCell {
  value: ExcelValue;
  bold?: boolean;
  /** Number format, e.g. "0%" for a rate stored as a fraction. */
  format?: string;
  /** Text and background colours (#RRGGBB). */
  color?: string;
  fill?: string;
}

export type ExcelRow = (ExcelValue | ExcelCell)[];

export interface ExcelSheet {
  /** Name of the sheet's tab. */
  name: string;
  /** The first row is the header. */
  rows: ExcelRow[];
}

const HEADER_FILL = "#F1F1EF";
/** A count of zero, as the app shows it (--status-critical). */
export const ZERO_COLOR = "#D03B3B";
const MIN_WIDTH = 8;
const MAX_WIDTH = 60;
const DATE_FORMAT = "dd/mm/yyyy";

const isCell = (cell: ExcelValue | ExcelCell): cell is ExcelCell => typeof cell === "object" && cell !== null && !(cell instanceof Date);
const valueOf = (cell: ExcelValue | ExcelCell): ExcelValue => (isCell(cell) ? cell.value : cell);

/** A sheet name Excel accepts: 31 characters at most, none of `[ ] : * ? /` or a backslash. */
export function sheetName(name: string): string {
  const clean = name.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim();
  return clean.slice(0, 31) || "Feuille";
}

/** Width of each column, in characters, from what it holds. */
export function columnWidths(rows: readonly ExcelRow[]): number[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, c) => {
      const value = valueOf(cell);
      const length = value == null ? 0 : value instanceof Date ? DATE_FORMAT.length : String(value).length;
      widths[c] = Math.max(widths[c] ?? MIN_WIDTH, Math.min(MAX_WIDTH, length + 2));
    });
  }
  return Array.from(widths, (w) => w ?? MIN_WIDTH);
}

/** The rows as the Excel writer takes them: empty cells stay empty, numbers stay numbers, the header is bold, zeros are red. */
export function sheetCells(sheet: ExcelSheet) {
  return sheet.rows.map((row, r) =>
    row.map((cell) => {
      const value = valueOf(cell);
      const options = isCell(cell) ? cell : null;
      const header = r === 0;
      if (value == null || value === "") return header ? { value: "", type: String, backgroundColor: HEADER_FILL } : null;
      if (value instanceof Date) return { value, type: Date, format: options?.format ?? DATE_FORMAT, ...(options?.bold && { fontWeight: "bold" as const }) };
      const color = options?.color ?? (!header && value === 0 ? ZERO_COLOR : undefined);
      return {
        value,
        type: typeof value === "number" ? Number : String,
        ...((header || options?.bold) && { fontWeight: "bold" as const }),
        ...(header && { backgroundColor: HEADER_FILL, wrap: true, alignVertical: "center" as const }),
        ...(options?.format && { format: options.format }),
        ...(color && { textColor: color }),
        ...(options?.fill && { backgroundColor: options.fill }),
      };
    }),
  );
}

/** Saves a workbook from the browser as `<fileName>.xlsx`. */
export async function downloadExcel(fileName: string, sheet: ExcelSheet): Promise<void> {
  // Loaded when a download is asked for: the writer is not part of the pages' first load.
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  await writeExcelFile(sheetCells(sheet), {
    sheet: sheetName(sheet.name),
    columns: columnWidths(sheet.rows).map((width) => ({ width })),
    stickyRowsCount: 1,
  }).toFile(`${fileName}.xlsx`);
}
