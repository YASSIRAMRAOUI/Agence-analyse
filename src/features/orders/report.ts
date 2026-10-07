/**
 * The "Commandes Distributeur" Salesforce report: column mapping, typed rows
 * and consistency checks against the totals printed in the export.
 */
import type { ImportCheck } from "@/db/schema";
import {
  parseSalesforceReport,
  salesforceIdFromUrl,
  type ParsedReport,
  type ReportCell,
} from "@/lib/salesforce/report-parser";
import { emptyToNull, parseBoolean, parseDate, parseMoney } from "@/lib/salesforce/values";
import { normalizeLabel } from "@/lib/text";
import { ORDER_COLUMNS, type OrderColumnKey } from "./columns";

export const ORDERS_DATASET = "orders";

export { ORDER_COLUMNS };

type ColumnKey = OrderColumnKey;

const REQUIRED_COLUMNS: ColumnKey[] = ["orderNumber", "startDate", "agency"];

/** Every data row starts with the order number. */
export const ORDER_ROW_START = /^\d{4,}(?:\s|$)/;

/** One order as read from a report row. Stored as JSON in order snapshots. */
export interface OrderRecord {
  orderNumber: string;
  sfId: string | null;
  url: string | null;
  icc: string | null;
  lineNumber: string | null;
  customerName: string | null;
  customerSfId: string | null;
  orderType: string | null;
  withPortability: boolean | null;
  agencyLabel: string | null;
  agencyCode: string | null;
  agencyName: string | null;
  agencySfId: string | null;
  offer: string | null;
  subscriptionOffer: string | null;
  offerFamily: string | null;
  offerType: string | null;
  status: string | null;
  /** ISO date (YYYY-MM-DD). */
  startDate: string;
  paymentMode: string | null;
  transactionCode: string | null;
  amountCents: number | null;
  currency: string | null;
  createdBy: string | null;
  migrationType: string | null;
  /** Values of columns this version of the app does not know yet. */
  extra: Record<string, string>;
}

export interface RowIssue {
  /** 1-based row number in the report table. */
  row: number;
  message: string;
}

export interface OrdersReport {
  report: ParsedReport;
  records: OrderRecord[];
  /** Rows that could not be imported. */
  rowIssues: RowIssue[];
  checks: ImportCheck[];
  warnings: string[];
  unknownColumns: string[];
  /** Dates covered by the export (date filter, widened to the rows' dates). */
  period: { start: string; end: string } | null;
  totalAmountCents: number;
}

/** The file is a readable report, but not the one this dataset expects. */
export class DatasetMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatasetMismatchError";
  }
}

export function parseOrdersReport(content: string): OrdersReport {
  const report = parseSalesforceReport(content, {
    expectedColumns: Object.values(ORDER_COLUMNS),
    rowStartPattern: ORDER_ROW_START,
  });

  const indexByLabel = new Map(report.columns.map((label, i) => [normalizeLabel(label), i]));
  const col: Partial<Record<ColumnKey, number>> = {};
  for (const [key, label] of Object.entries(ORDER_COLUMNS) as [ColumnKey, string][]) {
    const i = indexByLabel.get(normalizeLabel(label));
    if (i !== undefined) col[key] = i;
  }

  const missingRequired = REQUIRED_COLUMNS.filter((k) => col[k] === undefined);
  if (missingRequired.length > 0) {
    throw new DatasetMismatchError(
      `Ce fichier ne correspond pas au rapport « Commandes Distributeur » : colonne(s) ${quoteList(
        missingRequired.map((k) => ORDER_COLUMNS[k]),
      )} introuvable(s). Colonnes lues : ${quoteList(report.columns)}.`,
    );
  }

  const warnings = [...report.warnings];
  const missingOptional = (Object.keys(ORDER_COLUMNS) as ColumnKey[]).filter((k) => col[k] === undefined);
  if (missingOptional.length > 0) {
    warnings.push(`Colonne(s) absente(s) du fichier : ${quoteList(missingOptional.map((k) => ORDER_COLUMNS[k]))}.`);
  }
  const knownIndexes = new Set(Object.values(col));
  const unknownColumns = report.columns.filter((_, i) => !knownIndexes.has(i));
  if (unknownColumns.length > 0) {
    warnings.push(`Nouvelle(s) colonne(s) conservée(s) telle(s) quelle(s) : ${quoteList(unknownColumns)}.`);
  }

  const records: OrderRecord[] = [];
  const rowIssues: RowIssue[] = [];
  const positionByNumber = new Map<string, number>();

  report.rows.forEach((cells, r) => {
    const row = r + 1;
    const cell = (k: ColumnKey): ReportCell | undefined => (col[k] === undefined ? undefined : cells[col[k]!]);
    const text = (k: ColumnKey) => emptyToNull(cell(k)?.text);

    const orderNumber = text("orderNumber");
    if (!orderNumber) {
      rowIssues.push({ row, message: "Numéro de commande manquant." });
      return;
    }
    const startDate = parseDate(cell("startDate")?.text);
    if (!startDate) {
      rowIssues.push({ row, message: `Commande ${orderNumber} : date de début illisible (« ${cell("startDate")?.text ?? ""} »).` });
      return;
    }
    const money = parseMoney(cell("amount")?.text);
    if (text("amount") && !money) warnings.push(`Commande ${orderNumber} : montant illisible (« ${cell("amount")?.text} »).`);

    const agencyLabel = text("agency");
    const agency = agencyLabel ? parseAgencyLabel(agencyLabel) : null;
    const extra: Record<string, string> = {};
    report.columns.forEach((label, i) => {
      if (!knownIndexes.has(i) && cells[i]?.text) extra[label] = cells[i].text;
    });

    const record: OrderRecord = {
      orderNumber,
      sfId: salesforceIdFromUrl(cell("orderNumber")?.url),
      url: cell("orderNumber")?.url ?? null,
      icc: text("icc"),
      lineNumber: text("lineNumber"),
      customerName: text("customer"),
      customerSfId: salesforceIdFromUrl(cell("customer")?.url),
      orderType: text("orderType"),
      withPortability: parseBoolean(cell("withPortability")?.text),
      agencyLabel,
      agencyCode: agency?.code ?? null,
      agencyName: agency?.name ?? null,
      agencySfId: salesforceIdFromUrl(cell("agency")?.url),
      offer: text("offer"),
      subscriptionOffer: text("subscriptionOffer"),
      offerFamily: text("offerFamily"),
      offerType: text("offerType"),
      status: text("status"),
      startDate,
      paymentMode: text("paymentMode"),
      transactionCode: text("transactionCode"),
      amountCents: money?.cents ?? null,
      currency: money?.currency ?? null,
      createdBy: text("createdBy"),
      migrationType: text("migrationType"),
      extra,
    };

    const previous = positionByNumber.get(orderNumber);
    if (previous !== undefined) {
      warnings.push(`Commande ${orderNumber} présente plusieurs fois : la dernière ligne est conservée.`);
      records[previous] = record;
    } else {
      positionByNumber.set(orderNumber, records.length);
      records.push(record);
    }
  });

  const totalAmountCents = records.reduce((sum, r) => sum + (r.amountCents ?? 0), 0);
  const period = resolvePeriod(report, records, warnings);

  return {
    report,
    records,
    rowIssues,
    checks: buildChecks(report, records, col, totalAmountCents),
    warnings,
    unknownColumns,
    period,
    totalAmountCents,
  };
}

/**
 * "Agences CPD06I1764 CPD06I1764 IWACO IVORY" → code "CPD06I1764", name "IWACO IVORY".
 * Labels without a recognisable code keep their full text as name.
 */
export function parseAgencyLabel(label: string): { code: string | null; name: string } {
  const tokens = label.trim().split(/\s+/);
  let i = /^agences?$/i.test(tokens[0] ?? "") ? 1 : 0;
  const candidate = tokens[i] ?? "";
  if (/^[A-Z0-9]{6,}$/i.test(candidate) && /\d/.test(candidate) && /[A-Z]/i.test(candidate)) {
    const code = candidate.toUpperCase();
    i++;
    while (tokens[i]?.toUpperCase() === code) i++;
    return { code, name: tokens.slice(i).join(" ") || code };
  }
  return { code: null, name: tokens.slice(i).join(" ") || label.trim() };
}

function resolvePeriod(report: ParsedReport, records: OrderRecord[], warnings: string[]) {
  const dates = records.map((r) => r.startDate).sort();
  let start = report.period?.start ?? dates[0];
  let end = report.period?.end ?? dates[dates.length - 1];
  if (!start || !end) return null;
  if (dates.length > 0 && (dates[0] < start || dates[dates.length - 1] > end)) {
    warnings.push("Certaines commandes sont datées hors de la période du filtre du rapport.");
    if (dates[0] < start) start = dates[0];
    if (dates[dates.length - 1] > end) end = dates[dates.length - 1];
  }
  return { start, end };
}

function buildChecks(
  report: ParsedReport,
  records: OrderRecord[],
  col: Partial<Record<ColumnKey, number>>,
  totalAmountCents: number,
): ImportCheck[] {
  const checks: ImportCheck[] = [];
  const footerAt = (k: ColumnKey) => (col[k] === undefined ? null : emptyToNull(report.footer?.cells[col[k]!]));
  const summaryTotal = (k: ColumnKey) => {
    const label = normalizeLabel(ORDER_COLUMNS[k]);
    const entry = Object.entries(report.summary.totals).find(([l]) => normalizeLabel(l) === label);
    return entry ? emptyToNull(entry[1]) : null;
  };

  const expectedCount = report.footer?.recordCount ?? report.summary.recordCount;
  if (expectedCount != null) {
    checks.push({
      label: "Nombre d'enregistrements",
      expected: String(expectedCount),
      actual: String(report.rows.length),
      ok: expectedCount === report.rows.length,
    });
  }
  if (records.length !== report.rows.length) {
    checks.push({
      label: "Lignes importables",
      expected: String(report.rows.length),
      actual: String(records.length),
      ok: false,
    });
  }

  const expectedAmount = parseMoney(footerAt("amount") ?? summaryTotal("amount"));
  if (expectedAmount) {
    checks.push({
      label: "Total Montant",
      expected: formatCents(expectedAmount.cents),
      actual: formatCents(totalAmountCents),
      ok: expectedAmount.cents === totalAmountCents,
    });
  }

  const expectedPortability = footerAt("withPortability") ?? summaryTotal("withPortability");
  if (expectedPortability != null) {
    const actual = records.filter((r) => r.withPortability === true).length;
    checks.push({
      label: "Avec portabilité",
      expected: expectedPortability,
      actual: String(actual),
      ok: Number(expectedPortability) === actual,
    });
  }
  return checks;
}

function formatCents(cents: number): string {
  return `MAD ${(cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function quoteList(values: readonly string[]): string {
  return values.map((v) => `« ${v} »`).join(", ");
}
