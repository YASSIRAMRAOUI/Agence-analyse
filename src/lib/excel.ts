/**
 * Excel workbooks (.xlsx) saved from the browser: one sheet, real numbers, and
 * colours that make it read at a glance: a navy header that stays in view,
 * every other line shaded, agency and total lines picked out, zeros in red.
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
  /** Leading columns that stay in view when scrolling right (the names). */
  stickyColumns?: number;
}

/** The navy of the logo, for the header. */
const HEADER_FILL = "#1E2A78";
const HEADER_TEXT = "#FFFFFF";
/** Every other line, to follow a row across a wide table. */
const STRIPE_FILL = "#F4F6F9";
/** Fills hide Excel's gridlines: thin borders draw them again. */
const BORDER_COLOR = "#D5D9E2";
/** A count of zero, as the app shows it (--status-critical). */
export const ZERO_COLOR = "#D03B3B";
/** The agency repeated on each of its users' lines: there, but quiet. */
export const MUTED_COLOR = "#6B7280";
/** Lines that sum up others: an agency (teal of the logo, light) and the total (navy, light). */
export const LINE_FILLS = { group: "#DDF3F2", total: "#DCE1F3" } as const;
const MIN_WIDTH = 8;
const MAX_WIDTH = 60;
const DATE_FORMAT = "dd/mm/yyyy";

const isCell = (cell: ExcelValue | ExcelCell): cell is ExcelCell => typeof cell === "object" && cell !== null && !(cell instanceof Date);
const valueOf = (cell: ExcelValue | ExcelCell): ExcelValue => (isCell(cell) ? cell.value : cell);

/** A line that sums up others, bold on its tint; a cell with a colour of its own (a rate's status) keeps it. */
export function summaryLine(kind: keyof typeof LINE_FILLS, row: ExcelRow): ExcelRow {
  return row.map((cell) => {
    const own = isCell(cell) ? cell : { value: cell };
    return { ...own, bold: true, fill: own.fill ?? LINE_FILLS[kind] };
  });
}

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

/**
 * The rows as the Excel writer takes them: numbers stay numbers, blanks stay
 * blank, and every cell of the table gets its colours (the empty ones too, so
 * that lines and borders run across).
 */
export function sheetCells(sheet: ExcelSheet) {
  const width = Math.max(0, ...sheet.rows.map((row) => row.length));
  return sheet.rows.map((row, r) => {
    const header = r === 0;
    const stripe = !header && r % 2 === 0;
    return Array.from({ length: width }, (_, c) => {
      const cell = row[c];
      const value = valueOf(cell);
      const options = isCell(cell) ? cell : null;
      const fill = header ? HEADER_FILL : (options?.fill ?? (stripe ? STRIPE_FILL : undefined));
      const color = header ? HEADER_TEXT : (options?.color ?? (value === 0 ? ZERO_COLOR : undefined));
      const style = {
        ...(fill && { backgroundColor: fill }),
        ...(color && { textColor: color }),
        ...((header || options?.bold) && { fontWeight: "bold" as const }),
        ...(header && { wrap: true, alignVertical: "center" as const }),
        borderStyle: "thin" as const,
        borderColor: BORDER_COLOR,
      };
      // A blank keeps its colours and borders, without a value.
      if (value == null || value === "") return style;
      if (value instanceof Date) return { value, type: Date, format: options?.format ?? DATE_FORMAT, ...style };
      return { value, type: typeof value === "number" ? Number : String, ...(options?.format && { format: options.format }), ...style };
    });
  });
}

/** Saves a workbook from the browser as `<fileName>.xlsx`. */
export async function downloadExcel(fileName: string, sheet: ExcelSheet): Promise<void> {
  // Loaded when a download is asked for: the writer is not part of the pages' first load.
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  await writeExcelFile(sheetCells(sheet), {
    sheet: sheetName(sheet.name),
    columns: columnWidths(sheet.rows).map((width) => ({ width })),
    stickyRowsCount: 1,
    ...(sheet.stickyColumns && { stickyColumnsCount: sheet.stickyColumns }),
  }).toFile(`${fileName}.xlsx`);
}
