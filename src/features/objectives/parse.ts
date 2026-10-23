/**
 * Reader of the monthly objectives workbook (.xlsx): one line per user, with
 * their agency (« PDV », and « Code POS » when the sheet has it), their name
 * (« Nom & Prénom »), their « LOGIN », then one column per objective. The
 * sheet is recognised by its header row, not by its position.
 */
import readXlsxFile from "read-excel-file/node";
import { parseLocaleNumber } from "@/lib/salesforce/values";
import { cleanSpaces, nameKey, normalizeLabel } from "@/lib/text";

export interface ObjectiveLine {
  /** Row in the sheet (1-based), for messages. */
  row: number;
  agency: string;
  agencyCode: string | null;
  seller: string;
  login: string | null;
  /** « DSM »: the supervisor of the line, when the sheet has that column. */
  supervisor: string | null;
  /** One value per objective column. */
  values: (number | null)[];
}

export interface ParsedObjectives {
  sheet: string;
  /** Headers of the objective columns, as written. */
  columns: string[];
  lines: ObjectiveLine[];
  warnings: string[];
}

/** The file is not a workbook this importer understands. */
export class ObjectivesFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ObjectivesFormatError";
  }
}

type Cell = string | number | boolean | Date | null;
type Rows = Cell[][];

const HEADER_SCAN_ROWS = 15;
const AGENCY_HEADERS = ["pdv", "agence", "point de vente"];
const SELLER_HEADERS = ["nom & prenom", "nom et prenom", "nom prenom", "cdc", "utilisateur"];
/** Columns that describe the line; every other column holding numbers is an objective. */
const OTHER_HEADERS = new Set([...AGENCY_HEADERS, ...SELLER_HEADERS, "code pos", "login", "asm", "dsm", "region", "type pdv"]);

interface Header {
  row: number;
  agency: number;
  seller: number;
  code: number | undefined;
  login: number | undefined;
  supervisor: number | undefined;
  /** Header labels as written, by column index. */
  labels: (string | null)[];
}

export async function parseObjectives(file: Buffer): Promise<ParsedObjectives> {
  let sheets: { sheet: string; data: Rows }[];
  try {
    sheets = (await readXlsxFile(file)) as unknown as { sheet: string; data: Rows }[];
  } catch {
    throw new ObjectivesFormatError("Fichier illisible : un classeur Excel (.xlsx) est attendu.");
  }
  const found = sheets.flatMap(({ sheet, data }) => {
    const header = findHeader(data);
    return header ? [{ sheet, data, header }] : [];
  });
  if (found.length === 0) {
    throw new ObjectivesFormatError(
      "Aucune feuille d'objectifs reconnue : une ligne d'en-têtes avec « PDV » et « Nom & Prénom » est attendue, suivie d'une colonne par objectif.",
    );
  }
  // A workbook can hold the objectives and tables computed from them: the sheet named after the objectives is the source.
  const chosen = found.find((f) => normalizeLabel(f.sheet).includes("objectif")) ?? found[0];
  const parsed: ParsedObjectives = { sheet: chosen.sheet, columns: [], lines: [], warnings: [] };
  if (found.length > 1) {
    const others = found.filter((f) => f !== chosen).map((f) => `« ${f.sheet} »`);
    parsed.warnings.push(`Plusieurs feuilles ont ces colonnes ; seule « ${chosen.sheet} » est lue (ignorée(s) : ${others.join(", ")}).`);
  }
  readLines(chosen.data, chosen.header, parsed);
  if (parsed.lines.length === 0) throw new ObjectivesFormatError(`La feuille « ${chosen.sheet} » ne contient aucune ligne d'objectifs.`);
  if (parsed.columns.length === 0) throw new ObjectivesFormatError(`La feuille « ${chosen.sheet} » ne contient aucune colonne d'objectifs chiffrés.`);
  return parsed;
}

/** Finds the first row naming both the agency and the user columns (compared without case or accents). */
function findHeader(data: Rows): Header | null {
  for (let r = 0; r < Math.min(data.length, HEADER_SCAN_ROWS); r++) {
    const labels = data[r].map(text);
    const columns = new Map<string, number>();
    labels.forEach((label, c) => {
      if (label && !columns.has(normalizeLabel(label))) columns.set(normalizeLabel(label), c);
    });
    const first = (names: string[]) => names.map((n) => columns.get(n)).find((c) => c !== undefined);
    const agency = first(AGENCY_HEADERS);
    const seller = first(SELLER_HEADERS);
    if (agency !== undefined && seller !== undefined) {
      return { row: r, agency, seller, code: columns.get("code pos"), login: columns.get("login"), supervisor: columns.get("dsm"), labels };
    }
  }
  return null;
}

function text(cell: Cell | undefined): string | null {
  if (cell == null || cell instanceof Date || typeof cell === "boolean") return null;
  const value = cleanSpaces(String(cell));
  return value === "" ? null : value;
}

function numeric(cell: Cell | undefined): number | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? cell : null;
  const value = text(cell);
  return value == null ? null : parseLocaleNumber(value);
}

/** A cell holding "0", "-", "n/a" or "#N/A" stands for "nothing" (lookups that found no match). */
function filled(value: string | null): string | null {
  return value == null || /^(0|-|#?n\/a)$/i.test(value) ? null : value;
}

function readLines(data: Rows, header: Header, parsed: ParsedObjectives) {
  const at = (row: Cell[], column: number | undefined) => (column === undefined ? null : filled(text(row[column])));
  const sellerHeader = normalizeLabel(header.labels[header.seller] ?? "");

  // The lines of users first: what else the sheet holds (totals, notes, a repeated header) says nothing about the columns.
  const candidates: { row: number; cells: Cell[]; seller: string | null; agency: string | null }[] = [];
  data.slice(header.row + 1).forEach((cells, i) => {
    const seller = at(cells, header.seller);
    const agency = at(cells, header.agency);
    if (!seller && !agency) return;
    // Total lines are expected, wherever their label is written.
    if (/^total/i.test(seller ?? "") || /^total/i.test(agency ?? "")) return;
    if (seller && normalizeLabel(seller) === sellerHeader) return;
    candidates.push({ row: header.row + 2 + i, cells, seller, agency });
  });

  // An objective column mostly holds numbers: a column of text, dates or ticks (comments, status…) is not one.
  const isOther = (cell: Cell | undefined) =>
    cell instanceof Date || typeof cell === "boolean" || (typeof cell === "string" && filled(text(cell)) != null && numeric(cell) == null);
  const valueColumns: number[] = [];
  const skippedColumns: string[] = [];
  header.labels.forEach((label, c) => {
    if (!label || OTHER_HEADERS.has(normalizeLabel(label))) return;
    const cells = candidates.map((line) => line.cells[c]);
    const numbers = cells.filter((cell) => numeric(cell) != null).length;
    const others = cells.filter(isOther).length;
    if (numbers > others) {
      valueColumns.push(c);
      parsed.columns.push(label);
      if (others > 0) parsed.warnings.push(`Colonne « ${label} » : ${others} valeur(s) non numérique(s) lue(s) comme vide(s).`);
    } else {
      skippedColumns.push(label);
    }
  });
  if (skippedColumns.length > 0) {
    parsed.warnings.push(`Colonne(s) sans objectif chiffré ignorée(s) : ${skippedColumns.map((l) => `« ${l} »`).join(", ")}.`);
  }

  // The same name on two lines of an agency is one person written twice; in two agencies, it may be two people.
  const seen = new Map<string, number>();
  const incomplete: number[] = [];
  for (const { row, cells, seller, agency } of candidates) {
    if (!seller || !agency) {
      // A line whose agency or name was left blank (merged cells): its values would be lost silently.
      if (valueColumns.some((c) => numeric(cells[c]) != null)) incomplete.push(row);
      continue;
    }
    const agencyCode = at(cells, header.code)?.replace(/\s+/g, "").toUpperCase() ?? null;
    const key = `${nameKey(seller)}|${agencyCode ?? normalizeLabel(agency)}`;
    const first = seen.get(key);
    if (first !== undefined) {
      parsed.warnings.push(`${seller} figure aux lignes ${first} et ${row} ; la première est retenue.`);
      continue;
    }
    seen.set(key, row);
    parsed.lines.push({ row, agency, agencyCode, seller, login: at(cells, header.login), supervisor: at(cells, header.supervisor), values: valueColumns.map((c) => numeric(cells[c])) });
  }
  if (incomplete.length > 0) {
    const list = incomplete.length > 8 ? `${incomplete.slice(0, 8).join(", ")}…` : incomplete.join(", ");
    parsed.warnings.push(`${incomplete.length} ligne(s) ignorée(s) (PDV ou Nom & Prénom manquant) : ligne(s) ${list}.`);
  }
}
