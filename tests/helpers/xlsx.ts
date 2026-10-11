/**
 * Test helper: writes a minimal .xlsx workbook from plain rows, so tests can
 * build a static base from synthetic data.
 *
 * An .xlsx file is a zip of XML parts. Only what a reader needs is written:
 * the content types, the two relationship parts, the workbook and one part
 * per sheet. Strings are inline (no shared strings table), numbers and
 * booleans are plain cells and a `null` cell is left out, as Excel does for an
 * empty one.
 */
import { strToU8, zipSync } from "fflate";

export type XlsxCell = string | number | boolean | null;

export interface XlsxSheet {
  sheet: string;
  rows: XlsxCell[][];
}

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const PACKAGE_RELS_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const DOCUMENT_RELS_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

export function writeXlsx(sheets: XlsxSheet[]): Buffer {
  const parts: Record<string, string> = {
    "[Content_Types].xml":
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="${CONTENT_TYPE}.sheet.main+xml"/>` +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CONTENT_TYPE}.worksheet+xml"/>`).join("") +
      `</Types>`,
    "_rels/.rels":
      `<Relationships xmlns="${PACKAGE_RELS_NS}">` +
      `<Relationship Id="rId1" Type="${DOCUMENT_RELS_NS}/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
    "xl/workbook.xml":
      `<workbook xmlns="${MAIN_NS}" xmlns:r="${DOCUMENT_RELS_NS}"><sheets>` +
      sheets.map(({ sheet }, i) => `<sheet name="${escapeXml(sheet)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
      `</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels":
      `<Relationships xmlns="${PACKAGE_RELS_NS}">` +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${DOCUMENT_RELS_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `</Relationships>`,
  };
  sheets.forEach(({ rows }, i) => {
    parts[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet xmlns="${MAIN_NS}"><sheetData>${rows.map(rowXml).join("")}</sheetData></worksheet>`;
  });
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(parts).map(([path, xml]) => [path, strToU8(XML_HEADER + xml)]))));
}

/** A row without any value is left out: its number is kept by the `r` attribute of the next ones. */
function rowXml(cells: XlsxCell[], index: number): string {
  const xml = cells.map((cell, column) => cellXml(cell, `${columnName(column)}${index + 1}`)).join("");
  return xml === "" ? "" : `<row r="${index + 1}">${xml}</row>`;
}

function cellXml(cell: XlsxCell, reference: string): string {
  if (cell == null) return "";
  if (typeof cell === "number") return `<c r="${reference}"><v>${cell}</v></c>`;
  if (typeof cell === "boolean") return `<c r="${reference}" t="b"><v>${cell ? 1 : 0}</v></c>`;
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
}

/** 0 → "A", 25 → "Z", 26 → "AA". */
function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
