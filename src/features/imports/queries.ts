import { and, asc, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { imports, orderSnapshots } from "@/db/schema";
import { ORDERS_DATASET } from "@/features/orders/report";

export async function listImports(db: Db) {
  return db
    .select({
      id: imports.id,
      dataset: imports.dataset,
      fileName: imports.fileName,
      periodStart: imports.periodStart,
      periodEnd: imports.periodEnd,
      capturedAt: imports.capturedAt,
      importedAt: imports.importedAt,
      rowCount: imports.rowCount,
      totalAmountCents: imports.totalAmountCents,
      stats: imports.stats,
      checks: imports.checks,
      warnings: imports.warnings,
    })
    .from(imports)
    .where(eq(imports.dataset, ORDERS_DATASET))
    .orderBy(desc(imports.importedAt), desc(imports.id));
}

export type ImportListRow = Awaited<ReturnType<typeof listImports>>[number];

export async function getImportDetail(db: Db, id: number) {
  const [row] = await db
    .select({
      id: imports.id,
      dataset: imports.dataset,
      fileName: imports.fileName,
      fileSize: imports.fileSize,
      periodStart: imports.periodStart,
      periodEnd: imports.periodEnd,
      capturedAt: imports.capturedAt,
      importedAt: imports.importedAt,
      rowCount: imports.rowCount,
      totalAmountCents: imports.totalAmountCents,
      stats: imports.stats,
      checks: imports.checks,
      warnings: imports.warnings,
      meta: imports.meta,
    })
    .from(imports)
    .where(and(eq(imports.id, id), eq(imports.dataset, ORDERS_DATASET)));
  if (!row) return null;
  const rows = await db
    .select({ data: orderSnapshots.data })
    .from(orderSnapshots)
    .where(eq(orderSnapshots.importId, id))
    .orderBy(asc(orderSnapshots.id));
  // A daily report carries the description of its export (objectives uploads carry their own kind of meta).
  const meta = row.meta && !("kind" in row.meta) ? row.meta : null;
  return { ...row, meta, records: rows.map((r) => r.data) };
}

export async function getImportRawContent(db: Db, id: number) {
  const [row] = await db
    .select({ fileName: imports.fileName, rawContent: imports.rawContent })
    .from(imports)
    .where(and(eq(imports.id, id), eq(imports.dataset, ORDERS_DATASET)));
  return row ?? null;
}

export async function getLastImport(db: Db) {
  const [row] = await db
    .select({ id: imports.id, importedAt: imports.importedAt, periodEnd: imports.periodEnd })
    .from(imports)
    .where(eq(imports.dataset, ORDERS_DATASET))
    .orderBy(desc(imports.importedAt))
    .limit(1);
  return row ?? null;
}
