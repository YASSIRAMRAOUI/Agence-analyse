/**
 * Import pipeline: decode → parse → validate → dry run (preview) or commit.
 *
 * Only the "Commandes Distributeur" dataset exists today. A new kind of file
 * gets its own parser/ingest pair (see src/features/orders) and an entry in
 * `runImport`.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { imports, type ImportCheck, type ImportStats } from "@/db/schema";
import { ReportParseError } from "@/lib/salesforce/report-parser";
import { deleteOrdersImport, ingestOrders, type DatePeriod } from "@/features/orders/ingest";
import {
  DatasetMismatchError,
  ORDERS_DATASET,
  parseOrdersReport,
  type OrderRecord,
  type RowIssue,
} from "@/features/orders/report";
import { localIsoDate } from "@/lib/dates";
import { contentHash, normalizeContent } from "./decode";

export const DATASET_LABELS: Record<string, string> = {
  [ORDERS_DATASET]: "Commandes distributeur",
};

export interface ImportRequest {
  /** Decoded file content. */
  content: string;
  fileName: string | null;
  fileSize: number;
  /** When the export was taken: file modification time, or now for pasted text. */
  capturedAt: Date;
  /** Dates covered by the file, when the export does not state them. */
  periodOverride?: DatePeriod | null;
}

export interface ImportPreview {
  fileName: string | null;
  dataset: string;
  datasetLabel: string;
  reportTitle: string | null;
  period: (DatePeriod & { label: string | null }) | null;
  rowCount: number;
  expectedRowCount: number | null;
  totalAmountCents: number;
  checks: ImportCheck[];
  warnings: string[];
  rowIssues: RowIssue[];
  /** Same content already imported. */
  duplicateOf: { id: number; importedAt: string } | null;
  /** Effect of the import on the stored orders (null for duplicates). */
  stats: ImportStats | null;
  records: OrderRecord[];
}

export type ImportOutcome =
  | { ok: true; committed: boolean; importId: number | null; preview: ImportPreview }
  | { ok: false; fileName: string | null; error: string; needsPeriod?: boolean };

class DryRunRollback extends Error {
  constructor(readonly result: { importId: number; stats: ImportStats }) {
    super("dry run");
  }
}

/**
 * Parses a report and either previews (`dryRun`, everything rolled back) or
 * commits it. Both paths run the same code, so the preview's statistics are
 * exactly what the import will do.
 */
export async function runImport(db: Db, request: ImportRequest, { dryRun }: { dryRun: boolean }): Promise<ImportOutcome> {
  const content = normalizeContent(request.content);
  let parsed;
  try {
    parsed = parseOrdersReport(content);
  } catch (error) {
    if (error instanceof ReportParseError || error instanceof DatasetMismatchError) {
      return { ok: false, fileName: request.fileName, error: error.message };
    }
    throw error;
  }

  const stated = request.periodOverride ?? parsed.period;
  if (!stated) {
    return {
      ok: false,
      fileName: request.fileName,
      needsPeriod: true,
      error: "La date couverte par ce fichier est introuvable (ni filtre de date, ni commande). Indiquez-la manuellement.",
    };
  }
  const period = clampToCapture(stated, parsed.records, request.capturedAt);

  const fileHash = contentHash(content);
  const [duplicate] = await db
    .select({ id: imports.id, importedAt: imports.importedAt })
    .from(imports)
    .where(and(eq(imports.dataset, ORDERS_DATASET), eq(imports.fileHash, fileHash)));

  const preview: ImportPreview = {
    fileName: request.fileName,
    dataset: ORDERS_DATASET,
    datasetLabel: DATASET_LABELS[ORDERS_DATASET],
    reportTitle: parsed.report.title,
    period: { ...period, label: request.periodOverride ? null : (parsed.report.period?.label ?? null) },
    rowCount: parsed.records.length,
    expectedRowCount: parsed.report.footer?.recordCount ?? parsed.report.summary.recordCount,
    totalAmountCents: parsed.totalAmountCents,
    checks: parsed.checks,
    warnings: parsed.warnings,
    rowIssues: parsed.rowIssues,
    duplicateOf: duplicate ? { id: duplicate.id, importedAt: duplicate.importedAt.toISOString() } : null,
    stats: null,
    records: parsed.records,
  };
  if (duplicate) return { ok: true, committed: false, importId: duplicate.id, preview };

  const ingest = (tx: Db) =>
    ingestOrders(tx, {
      parsed,
      period,
      fileName: request.fileName,
      fileSize: request.fileSize,
      fileHash,
      capturedAt: request.capturedAt,
      rawContent: content,
    });

  try {
    const result = await db.transaction(async (tx) => {
      const r = await ingest(tx);
      if (dryRun) throw new DryRunRollback(r);
      return r;
    });
    return { ok: true, committed: true, importId: result.importId, preview: { ...preview, stats: result.stats } };
  } catch (error) {
    if (error instanceof DryRunRollback) {
      return { ok: true, committed: false, importId: null, preview: { ...preview, stats: error.result.stats } };
    }
    throw error;
  }
}

/**
 * An export cannot vouch for days after it was taken: a "this month" report
 * saved on the 15th covers the 1st to the 15th, not the whole month.
 */
function clampToCapture(period: DatePeriod, records: OrderRecord[], capturedAt: Date): DatePeriod {
  const capturedDay = localIsoDate(capturedAt);
  if (capturedDay >= period.end) return period;
  const lastRow = records.reduce((max, r) => (r.startDate > max ? r.startDate : max), period.start);
  const end = capturedDay > lastRow ? capturedDay : lastRow;
  return { start: period.start, end: end < period.end ? end : period.end };
}

export async function deleteImport(db: Db, importId: number) {
  return db.transaction((tx) => deleteOrdersImport(tx, importId));
}
