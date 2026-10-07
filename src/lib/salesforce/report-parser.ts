/**
 * Parser for Salesforce Lightning reports saved from the browser as plain text
 * (Firefox "Save Page As… → Text Files").
 *
 * That export keeps the report table as tab-separated cells, writes links as
 * `text <url>`, and soft-wraps every line at 72 columns. A wrapped line is
 * indistinguishable from a real row break at first sight, so rows are rebuilt
 * from the tab structure instead of the line structure:
 *
 * - every row has exactly `columns - 1` tabs, so splitting the table body on
 *   tabs yields interior cells plus "merged" cells holding the last cell of a
 *   row and the first cell of the next one;
 * - inside each merged cell, the real row break is the newline that is not
 *   inside a link, that could not have been produced by wrapping (the next
 *   word would have fitted on the line) and/or that is followed by something
 *   that looks like the start of a row;
 * - every other newline is a soft wrap and is joined back (with a space, or
 *   with nothing inside URLs and after hyphens/slashes).
 */
import { cleanSpaces, normalizeLabel } from "@/lib/text";
import { parseDate, parseInteger } from "./values";

export interface ReportCell {
  /** Cell text with soft line wraps removed and whitespace normalised. */
  text: string;
  /** Target of the link wrapping the cell text, when the export kept it. */
  url?: string;
}

export interface ReportPeriod {
  /** ISO date (YYYY-MM-DD). */
  start: string;
  end: string;
  /** Relative label shown in the filter, e.g. "Aujourd'hui". */
  label: string | null;
  /** Filtered field, e.g. "Date de début de la commande". */
  field: string | null;
}

export interface ParsedReport {
  title: string | null;
  /** Salesforce report id (00O…), taken from the page URL. */
  reportId: string | null;
  /** Date range of the report's date filter, when the export includes it. */
  period: ReportPeriod | null;
  /** Figures shown above the table. */
  summary: { recordCount: number | null; totals: Record<string, string> };
  filters: string[];
  lockedFilters: string[];
  columns: string[];
  rows: ReportCell[][];
  /** "total général(N enregistrements)" row; `cells` is aligned with `columns`. */
  footer: { recordCount: number | null; cells: string[] } | null;
  warnings: string[];
}

export interface ParseOptions {
  /** Header labels the caller expects; they help locate the table and the end of the header. */
  expectedColumns?: readonly string[];
  /** Matches the beginning of a data row (e.g. an order number). */
  rowStartPattern?: RegExp;
  /** Column at which the export soft-wraps lines (Firefox: 72). */
  wrapWidth?: number;
}

export class ReportParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportParseError";
  }
}

const DEFAULT_WRAP_WIDTH = 72;
const FOOTER_RE =
  /^\s*(?:total général|total general|grand total)\s*\(\s*([\d\s\u00a0\u202f.,]+?)\s*(?:enregistrements?|records?)\s*\)/i;
const LINK_START_RE = /^<(?:https?:|mailto:|javascript:|#|\/)/i;
const LINK_CELL_RE = /^(.*?)\s*<((?:https?:\/\/|\/)[^<>\s]*)>$/s;
const PSEUDO_LINK_RE = /\s*<(?:javascript:[^>]*|#)>/gi;
const SALESFORCE_ID_RE = /^[a-zA-Z0-9]{15}(?:[a-zA-Z0-9]{3})?$/;

export function parseSalesforceReport(raw: string, options: ParseOptions = {}): ParsedReport {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const warnings: string[] = [];

  const headerIdx = findHeaderLine(lines, options.expectedColumns);
  if (headerIdx < 0) {
    throw new ReportParseError(
      "Aucun tableau trouvé dans le fichier : la ligne d'en-tête (colonnes séparées par des tabulations) est introuvable.",
    );
  }

  const footerIdx = findIndexFrom(lines, headerIdx + 1, (l) => FOOTER_RE.test(l));
  let bodyEnd = footerIdx;
  let footer: ParsedReport["footer"] = null;
  let tableEnd: number;
  if (footerIdx >= 0) {
    const footerEnd = endOfBlock(lines, footerIdx);
    const cells = lines
      .slice(footerIdx, footerEnd)
      .join("\n")
      .split("\t")
      .map((c) => cleanSpaces(unwrap(c)));
    footer = { recordCount: parseInteger(FOOTER_RE.exec(lines[footerIdx])![1]), cells };
    tableEnd = footerEnd;
  } else {
    bodyEnd = endOfBlock(lines, headerIdx);
    tableEnd = bodyEnd;
    warnings.push("Ligne « total général » introuvable : impossible de vérifier le nombre d'enregistrements.");
  }

  const bodyLines = lines.slice(headerIdx, bodyEnd);
  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1].trim() === "") bodyLines.pop();
  const body = bodyLines.join("\n");

  let tabCount = 0;
  for (const ch of body) if (ch === "\t") tabCount++;
  const columnCount = resolveColumnCount(tabCount, footer?.cells.length, options.expectedColumns?.length);

  const rawRows = splitRows(body, columnCount, {
    wrapWidth: options.wrapWidth ?? DEFAULT_WRAP_WIDTH,
    rowStartPattern: options.rowStartPattern,
    expectedLastColumn: options.expectedColumns?.[columnCount - 1],
    firstLine: headerIdx + 1,
    warnings,
  });

  const columns = rawRows[0].map((c) => cleanSpaces(unwrap(c)));
  const rows = rawRows.slice(1).map((cells) => cells.map(toCell));

  return {
    title: extractTitle(lines),
    reportId: extractReportId(text),
    period: extractPeriod(lines, tableEnd),
    summary: extractSummary(lines, headerIdx),
    ...extractFilters(lines, tableEnd),
    columns,
    rows,
    footer,
    warnings,
  };
}

/** Returns the 15/18-character Salesforce record id at the end of a record URL. */
export function salesforceIdFromUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  const last = url.replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop() ?? "";
  return SALESFORCE_ID_RE.test(last) ? last : null;
}

// ---------------------------------------------------------------------------
// Table structure

interface SplitContext {
  wrapWidth: number;
  rowStartPattern?: RegExp;
  expectedLastColumn?: string;
  /** 1-based line number of the header, for error messages. */
  firstLine: number;
  warnings: string[];
}

function findHeaderLine(lines: string[], expected?: readonly string[]): number {
  if (expected && expected.length > 0) {
    const first = normalizeLabel(expected[0]);
    const idx = lines.findIndex((l) => l.includes("\t") && normalizeLabel(l).startsWith(first));
    if (idx >= 0) return idx;
  }
  return lines.findIndex((l) => l.includes("\t"));
}

function resolveColumnCount(tabCount: number, fromFooter?: number, expected?: number): number {
  for (const n of [fromFooter, expected]) {
    if (n && n >= 2 && tabCount >= n - 1 && tabCount % (n - 1) === 0) return n;
  }
  const n = fromFooter ?? expected;
  throw new ReportParseError(
    n
      ? `Structure du tableau incohérente : ${tabCount} tabulations ne correspondent pas à des lignes de ${n} colonnes.`
      : "Impossible de déterminer le nombre de colonnes du tableau (ligne « total général » absente).",
  );
}

/**
 * Splits the table body (header included) into raw cells, row by row.
 * Raw cells still contain soft-wrap newlines; see `unwrap`.
 */
function splitRows(body: string, n: number, ctx: SplitContext): string[][] {
  const tabs: number[] = [];
  for (let i = 0; i < body.length; i++) if (body[i] === "\t") tabs.push(i);
  const rowCount = tabs.length / (n - 1);
  const start = (k: number) => (k === 0 ? 0 : tabs[k - 1] + 1);
  const end = (k: number) => (k === tabs.length ? body.length : tabs[k]);

  const rows: string[][] = [];
  let carry = body.slice(start(0), end(0));
  for (let r = 0; r < rowCount; r++) {
    const base = r * (n - 1);
    const cells = [carry];
    for (let k = base + 1; k <= base + n - 2; k++) cells.push(body.slice(start(k), end(k)));
    const lastIdx = base + n - 1;
    const s = start(lastIdx);
    const e = end(lastIdx);
    if (r === rowCount - 1) {
      cells.push(body.slice(s, e));
    } else {
      const cut = findRowBreak(body, s, e, r === 0, ctx);
      cells.push(body.slice(s, cut));
      carry = body.slice(cut + 1, e);
    }
    rows.push(cells);
  }
  return rows;
}

/** Locates the real row break inside a cell spanning the end of one row and the start of the next. */
function findRowBreak(body: string, s: number, e: number, isHeader: boolean, ctx: SplitContext): number {
  const candidates: number[] = [];
  let inLink = false;
  for (let i = s; i < e; i++) {
    const ch = body[i];
    if (ch === "\n") {
      if (!inLink) candidates.push(i);
    } else if (ch === "<" && LINK_START_RE.test(body.slice(i, i + 13))) {
      inLink = true;
    } else if (ch === ">") {
      inLink = false;
    }
  }
  const lineOf = (pos: number) => ctx.firstLine + countNewlines(body, pos);
  if (candidates.length === 0) {
    throw new ReportParseError(`Fin de ligne introuvable dans le tableau (ligne ${lineOf(s)} du fichier).`);
  }
  if (candidates.length === 1) return candidates[0];

  if (isHeader && ctx.expectedLastColumn) {
    const target = normalizeLabel(ctx.expectedLastColumn);
    const hit = candidates.find((p) => normalizeLabel(unwrap(body.slice(s, p))) === target);
    if (hit !== undefined) return hit;
  }

  const byWidth = candidates.filter((p) => cannotBeSoftWrap(body, p, ctx.wrapWidth));
  const byPattern = ctx.rowStartPattern
    ? candidates.filter((p) => ctx.rowStartPattern!.test(body.slice(p + 1, e).trimStart()))
    : [];
  const choice = byPattern.find((p) => byWidth.includes(p)) ?? byPattern[0] ?? byWidth[0];
  if (choice !== undefined) return choice;

  ctx.warnings.push(`Séparation de lignes ambiguë près de la ligne ${lineOf(candidates[0])} du fichier.`);
  return candidates[0];
}

/**
 * True when the newline at `pos` cannot come from soft wrapping: the first
 * word of the next line would have fitted on the current one.
 */
function cannotBeSoftWrap(body: string, pos: number, wrapWidth: number): boolean {
  const lineStart = body.lastIndexOf("\n", pos - 1) + 1;
  const lineLength = pos - lineStart;
  // Over-estimate the next word (stop at spaces only; a trailing tab sticks
  // to the word) so that a real soft wrap is never mistaken for a row break.
  let word = 0;
  for (let i = pos + 1; i < body.length; i++) {
    const ch = body[i];
    if (ch === " " || ch === "\n") break;
    word++;
    if (ch === "\t") break;
  }
  return lineLength + 1 + word <= wrapWidth;
}

/** Removes soft-wrap newlines from a raw cell. */
export function unwrap(raw: string): string {
  let out = "";
  let inLink = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\n") {
      if (out.length === 0 || inLink) continue;
      const prev = out[out.length - 1];
      const beforePrev = out[out.length - 2];
      // "El-\nbzoq" and "…/\nSuite" were split without consuming a space.
      if ((prev === "-" || prev === "/") && beforePrev !== undefined && !/\s/.test(beforePrev)) continue;
      if (prev !== " ") out += " ";
      continue;
    }
    if (ch === "<" && LINK_START_RE.test(raw.slice(i, i + 13))) inLink = true;
    else if (ch === ">") inLink = false;
    out += ch;
  }
  return out.trim();
}

function toCell(raw: string): ReportCell {
  const text = unwrap(raw);
  const m = LINK_CELL_RE.exec(text);
  if (m) return { text: cleanSpaces(m[1]) || m[2], url: m[2] };
  return { text: cleanSpaces(text.replace(PSEUDO_LINK_RE, "")) };
}

// ---------------------------------------------------------------------------
// Page metadata (best effort: the page chrome is not part of the contract)

function extractTitle(lines: string[]): string | null {
  for (const l of lines) {
    const m = /^\s*(?:Rapport|Report)\s*:\s*(.+?)\s*$/.exec(l);
    if (m) return m[1];
  }
  const idx = lines.findIndex((l) => /^\s*(?:Rapport|Report)\s*$/.test(l));
  if (idx >= 0) {
    const next = nextNonEmpty(lines, idx);
    if (next) return next;
  }
  return null;
}

function extractReportId(text: string): string | null {
  return /(?:^|\/)report\/(00O[a-zA-Z0-9]{12,15})(?=[/?#>\s]|$)/m.exec(text)?.[1] ?? null;
}

function extractSummary(lines: string[], headerIdx: number): ParsedReport["summary"] {
  let recordCount: number | null = null;
  const totals: Record<string, string> = {};
  for (let i = 0; i < headerIdx; i++) {
    const t = lines[i].trim();
    if (/^(?:nombre total d['’]enregistrements|total records|record count)$/i.test(t)) {
      recordCount = parseInteger(nextNonEmpty(lines, i));
      continue;
    }
    const m = /^Total\s*:\s*(.+)$/i.exec(t);
    if (m) {
      const value = nextNonEmpty(lines, i);
      if (value && value !== "*") totals[m[1].trim()] = cleanSpaces(value);
    }
  }
  return { recordCount, totals };
}

function extractPeriod(lines: string[], from: number): ReportPeriod | null {
  for (let i = from; i < lines.length; i++) {
    const t = lines[i].trim();
    const m = /^(.*?)\s*\(([^()]*?\d{4})\s+[-–]\s+([^()]*?\d{4})\)$/.exec(t);
    if (!m) continue;
    const start = parseDate(m[2]);
    const end = parseDate(m[3]);
    if (!start || !end) continue;
    return {
      start: start <= end ? start : end,
      end: start <= end ? end : start,
      label: m[1] || null,
      field: previousNonEmpty(lines, i),
    };
  }
  return null;
}

function extractFilters(lines: string[], from: number): { filters: string[]; lockedFilters: string[] } {
  const lockedIdx = findIndexFrom(lines, from, (l) => /^\s*(?:filtres verrouillés|locked filters)\s*$/i.test(l));
  const panelIdx = findIndexFrom(lines, from, (l) => /^\s*(?:filtres|filters)\s*$/i.test(l));
  const filters =
    panelIdx >= 0
      ? collectBullets(lines, panelIdx + 1, lockedIdx >= 0 ? lockedIdx : lines.length).map((parts) =>
          parts.length >= 2 ? `${parts[0]} : ${parts.slice(1).join(" ")}` : parts.join(" "),
        )
      : [];
  const lockedFilters =
    lockedIdx >= 0 ? collectBullets(lines, lockedIdx + 1, lines.length).map((parts) => parts.join(" ")) : [];
  return { filters, lockedFilters };
}

/** Collects "  *" bullet items (each made of the indented lines that follow) until a blank line ends the list. */
function collectBullets(lines: string[], from: number, to: number): string[][] {
  const items: string[][] = [];
  let current: string[] | null = null;
  for (let i = from; i < to; i++) {
    const t = lines[i].trim();
    if (t === "") {
      if (items.length > 0 || current) break;
      continue;
    }
    if (t.startsWith("*")) {
      current = [];
      items.push(current);
      const rest = t.slice(1).trim();
      if (rest) current.push(rest);
      continue;
    }
    if (!current) continue;
    const value = cleanSpaces(t.replace(PSEUDO_LINK_RE, ""));
    if (value) current.push(value);
  }
  return items.filter((parts) => parts.length > 0);
}

// ---------------------------------------------------------------------------
// Small helpers

function findIndexFrom(lines: string[], from: number, predicate: (line: string) => boolean): number {
  for (let i = from; i < lines.length; i++) if (predicate(lines[i])) return i;
  return -1;
}

/** Index of the first blank line after `from` (exclusive end of a block). */
function endOfBlock(lines: string[], from: number): number {
  const idx = findIndexFrom(lines, from + 1, (l) => l.trim() === "");
  return idx < 0 ? lines.length : idx;
}

function nextNonEmpty(lines: string[], idx: number): string | null {
  for (let i = idx + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t) return t;
  }
  return null;
}

function previousNonEmpty(lines: string[], idx: number): string | null {
  for (let i = idx - 1; i >= 0; i--) {
    const t = lines[i].trim();
    if (t) return t;
  }
  return null;
}

function countNewlines(text: string, upTo: number): number {
  let n = 0;
  for (let i = 0; i < upTo; i++) if (text[i] === "\n") n++;
  return n;
}
