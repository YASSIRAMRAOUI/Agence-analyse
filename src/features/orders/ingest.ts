/**
 * Persistence of order reports.
 *
 * Each import stores its rows as snapshots (the history). The `orders` table
 * is a projection of those snapshots: for each order, the most recent capture
 * wins, and an order is flagged as removed when the most recent export
 * covering its date no longer lists it (e.g. cancelled during the day).
 * Re-running the projection after an import or a deletion keeps both views
 * consistent.
 */
import { and, eq, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  agencies,
  customers,
  imports,
  orderSnapshots,
  orders,
  sellers,
  type ImportStats,
} from "@/db/schema";
import { nameKey } from "@/lib/text";
import { ORDERS_DATASET, parseAgencyLabel, type OrderRecord, type OrdersReport } from "./report";

export interface DatePeriod {
  start: string;
  end: string;
}

export interface IngestInput {
  parsed: OrdersReport;
  period: DatePeriod;
  fileName: string | null;
  fileSize: number;
  fileHash: string;
  capturedAt: Date;
  rawContent: string;
}

export function emptyStats(): ImportStats {
  return { inserted: 0, updated: 0, unchanged: 0, removed: 0, restored: 0 };
}

export async function ingestOrders(db: Db, input: IngestInput): Promise<{ importId: number; stats: ImportStats }> {
  const { parsed, period } = input;
  const [created] = await db
    .insert(imports)
    .values({
      dataset: ORDERS_DATASET,
      fileName: input.fileName,
      fileHash: input.fileHash,
      fileSize: input.fileSize,
      periodStart: period.start,
      periodEnd: period.end,
      capturedAt: input.capturedAt,
      rowCount: parsed.records.length,
      totalAmountCents: parsed.totalAmountCents,
      checks: parsed.checks,
      warnings: [...parsed.warnings, ...parsed.rowIssues.map((i) => `Ligne ${i.row} ignorée : ${i.message}`)],
      meta: {
        reportTitle: parsed.report.title,
        reportId: parsed.report.reportId,
        periodLabel: parsed.report.period?.label ?? null,
        periodField: parsed.report.period?.field ?? null,
        filters: parsed.report.filters,
        lockedFilters: parsed.report.lockedFilters,
        columns: parsed.report.columns,
        unknownColumns: parsed.unknownColumns,
      },
      rawContent: input.rawContent,
    })
    .returning({ id: imports.id });

  for (const part of chunk(parsed.records)) {
    await db.insert(orderSnapshots).values(
      part.map((r) => ({
        importId: created.id,
        orderNumber: r.orderNumber,
        startDate: r.startDate,
        status: r.status,
        amountCents: r.amountCents,
        data: r,
      })),
    );
  }

  const { stats } = await projectOrders(db, {
    orderNumbers: parsed.records.map((r) => r.orderNumber),
    periods: [period],
  });
  await db.update(imports).set({ stats }).where(eq(imports.id, created.id));
  return { importId: created.id, stats };
}

/** Deletes an import and its snapshots, then re-projects the orders it touched. */
export async function deleteOrdersImport(db: Db, importId: number): Promise<ImportStats & { deleted: number }> {
  const [target] = await db
    .select({ periodStart: imports.periodStart, periodEnd: imports.periodEnd })
    .from(imports)
    .where(eq(imports.id, importId));
  if (!target) throw new Error(`Import ${importId} introuvable.`);
  const touched = await db
    .select({ orderNumber: orderSnapshots.orderNumber })
    .from(orderSnapshots)
    .where(eq(orderSnapshots.importId, importId));
  await db.delete(imports).where(eq(imports.id, importId));
  const { stats, deleted } = await projectOrders(db, {
    orderNumbers: touched.map((t) => t.orderNumber),
    periods: [{ start: target.periodStart, end: target.periodEnd }],
  });
  return { ...stats, deleted };
}

// ---------------------------------------------------------------------------
// Projection

type OrderInsert = typeof orders.$inferInsert;

/** Columns refreshed from the latest snapshot on every projection. */
const PROJECTED_COLUMNS = [
  "sfId", "url", "icc", "lineNumber", "customerId", "agencyId", "sellerId", "orderType", "withPortability",
  "offer", "subscriptionOffer", "offerFamily", "offerType", "status", "startDate", "paymentMode",
  "transactionCode", "amountCents", "currency", "migrationType", "extra", "firstImportId", "lastImportId",
  "removedAt", "removedByImportId", "updatedAt",
] as const satisfies readonly (keyof OrderInsert)[];

/** Columns whose change counts as an update in import statistics. */
const TRACKED_COLUMNS = [
  "icc", "lineNumber", "customerId", "agencyId", "sellerId", "orderType", "withPortability", "offer",
  "subscriptionOffer", "offerFamily", "offerType", "status", "startDate", "paymentMode", "transactionCode",
  "amountCents", "migrationType",
] as const satisfies readonly (keyof OrderInsert)[];

export async function projectOrders(
  db: Db,
  scope: { orderNumbers: Iterable<string>; periods: DatePeriod[] },
): Promise<{ stats: ImportStats; deleted: number }> {
  const affected = new Set(scope.orderNumbers);
  for (const p of scope.periods) {
    const rows = await db
      .select({ orderNumber: orders.orderNumber })
      .from(orders)
      .where(and(gte(orders.startDate, p.start), lte(orders.startDate, p.end)));
    for (const r of rows) affected.add(r.orderNumber);
  }
  const stats = emptyStats();
  const numbers = [...affected];
  if (numbers.length === 0) return { stats, deleted: 0 };

  // Imports ordered from the oldest to the most recent capture.
  const history = await db
    .select({
      id: imports.id,
      capturedAt: imports.capturedAt,
      importedAt: imports.importedAt,
      periodStart: imports.periodStart,
      periodEnd: imports.periodEnd,
    })
    .from(imports)
    .where(eq(imports.dataset, ORDERS_DATASET))
    .orderBy(imports.capturedAt, imports.id);
  const rank = new Map(history.map((imp, i) => [imp.id, i]));
  const latestCovering = (date: string) => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].periodStart <= date && date <= history[i].periodEnd) return history[i];
    }
    return null;
  };

  const snapshots: { importId: number; orderNumber: string; data: OrderRecord }[] = [];
  const existing = new Map<string, typeof orders.$inferSelect>();
  for (const part of chunk(numbers)) {
    snapshots.push(
      ...(await db
        .select({ importId: orderSnapshots.importId, orderNumber: orderSnapshots.orderNumber, data: orderSnapshots.data })
        .from(orderSnapshots)
        .where(inArray(orderSnapshots.orderNumber, part))),
    );
    for (const row of await db.select().from(orders).where(inArray(orders.orderNumber, part))) {
      existing.set(row.orderNumber, row);
    }
  }
  const byNumber = new Map<string, typeof snapshots>();
  for (const s of snapshots) {
    const list = byNumber.get(s.orderNumber);
    if (list) list.push(s);
    else byNumber.set(s.orderNumber, [s]);
  }

  const plans: { record: OrderRecord; firstImportId: number; lastImportId: number; removedBy: (typeof history)[number] | null }[] = [];
  const toDelete: string[] = [];
  for (const number of numbers) {
    const list = byNumber.get(number);
    if (!list || list.length === 0) {
      if (existing.has(number)) toDelete.push(number);
      continue;
    }
    list.sort((a, b) => rank.get(a.importId)! - rank.get(b.importId)!);
    const latest = list[list.length - 1];
    const covering = latestCovering(latest.data.startDate);
    const listedBy = new Set(list.map((s) => s.importId));
    plans.push({
      record: latest.data,
      firstImportId: list[0].importId,
      lastImportId: latest.importId,
      removedBy: covering && !listedBy.has(covering.id) ? covering : null,
    });
  }

  const ids = await resolveEntities(db, plans.map((p) => p.record));
  const now = new Date();
  const values: OrderInsert[] = plans.map(({ record: r, firstImportId, lastImportId, removedBy }) => ({
    orderNumber: r.orderNumber,
    sfId: r.sfId,
    url: r.url,
    icc: r.icc,
    lineNumber: r.lineNumber,
    customerId: ids.customer(r),
    agencyId: ids.agency(r),
    sellerId: ids.seller(r),
    orderType: r.orderType,
    withPortability: r.withPortability,
    offer: r.offer,
    subscriptionOffer: r.subscriptionOffer,
    offerFamily: r.offerFamily,
    offerType: r.offerType,
    status: r.status,
    startDate: r.startDate,
    paymentMode: r.paymentMode,
    transactionCode: r.transactionCode,
    amountCents: r.amountCents,
    currency: r.currency,
    migrationType: r.migrationType,
    extra: r.extra,
    firstImportId,
    lastImportId,
    removedAt: removedBy?.importedAt ?? null,
    removedByImportId: removedBy?.id ?? null,
    updatedAt: now,
  }));

  for (const v of values) {
    const old = existing.get(v.orderNumber);
    const removed = v.removedAt != null;
    if (!old) {
      stats.inserted++;
      if (removed) stats.removed++;
    } else if (removed && old.removedAt == null) {
      stats.removed++;
    } else if (!removed && old.removedAt != null) {
      stats.restored++;
    } else if (TRACKED_COLUMNS.some((k) => (old[k] ?? null) !== (v[k] ?? null))) {
      stats.updated++;
    } else {
      stats.unchanged++;
    }
  }

  const set = Object.fromEntries(
    PROJECTED_COLUMNS.map((k) => [k, sql.raw(`excluded."${orders[k].name}"`)]),
  ) as Record<(typeof PROJECTED_COLUMNS)[number], SQL>;
  for (const part of chunk(values, 500)) {
    await db.insert(orders).values(part).onConflictDoUpdate({ target: orders.orderNumber, set });
  }
  for (const part of chunk(toDelete)) {
    await db.delete(orders).where(inArray(orders.orderNumber, part));
  }
  return { stats, deleted: toDelete.length };
}

// ---------------------------------------------------------------------------
// Agencies, customers and sellers

function agencyKey(r: OrderRecord): string | null {
  if (!r.agencyLabel) return null;
  if (r.agencySfId) return `sf:${r.agencySfId}`;
  return r.agencyCode ? `code:${r.agencyCode}` : `label:${r.agencyLabel}`;
}

function customerKey(r: OrderRecord): string | null {
  if (r.customerSfId) return `sf:${r.customerSfId}`;
  return r.customerName ? `name:${r.customerName}` : null;
}

function sellerKey(r: OrderRecord): string | null {
  return r.createdBy ? nameKey(r.createdBy) : null;
}

/** Makes sure every agency, customer and seller referenced by `records` exists. */
export async function resolveEntities(db: Db, records: OrderRecord[]) {
  const agencyIds = await resolveAgencies(db, records);
  const customerIds = await resolveCustomers(db, records);
  const sellerIds = await resolveSellers(db, records);
  const lookup = (map: Map<string, number>, key: string | null) => (key ? (map.get(key) ?? null) : null);
  return {
    agency: (r: OrderRecord) => lookup(agencyIds, agencyKey(r)),
    customer: (r: OrderRecord) => lookup(customerIds, customerKey(r)),
    seller: (r: OrderRecord) => lookup(sellerIds, sellerKey(r)),
  };
}

async function resolveAgencies(db: Db, records: OrderRecord[]): Promise<Map<string, number>> {
  const refs = new Map<string, { sfId: string | null; code: string | null; label: string }>();
  for (const r of records) {
    const key = agencyKey(r);
    if (key && !refs.has(key)) refs.set(key, { sfId: r.agencySfId, code: r.agencyCode, label: r.agencyLabel! });
  }
  const ids = new Map<string, number>();
  if (refs.size === 0) return ids;

  const list = [...refs.values()];
  const sfIds = list.flatMap((a) => (a.sfId ? [a.sfId] : []));
  const codes = list.flatMap((a) => (a.code ? [a.code] : []));
  const conditions: SQL[] = [inArray(agencies.label, list.map((a) => a.label))];
  if (sfIds.length > 0) conditions.push(inArray(agencies.sfId, sfIds));
  if (codes.length > 0) conditions.push(inArray(agencies.code, codes));
  const known = await db
    .select({ id: agencies.id, sfId: agencies.sfId, code: agencies.code, label: agencies.label })
    .from(agencies)
    .where(or(...conditions));

  const bySfId = new Map<string, (typeof known)[number]>();
  const byCode = new Map<string, (typeof known)[number]>();
  const byLabel = new Map<string, (typeof known)[number]>();
  const register = (a: (typeof known)[number]) => {
    if (a.sfId) bySfId.set(a.sfId, a);
    if (a.code) byCode.set(a.code, a);
    byLabel.set(a.label, a);
  };
  known.forEach(register);

  for (const [key, ref] of refs) {
    const match = (ref.sfId && bySfId.get(ref.sfId)) || (ref.code && byCode.get(ref.code)) || byLabel.get(ref.label);
    if (match) {
      const patch: Partial<typeof agencies.$inferInsert> = {};
      if (match.label !== ref.label) patch.label = ref.label;
      if (!match.sfId && ref.sfId && !bySfId.has(ref.sfId)) patch.sfId = ref.sfId;
      if (!match.code && ref.code && !byCode.has(ref.code)) patch.code = ref.code;
      if (Object.keys(patch).length > 0) {
        await db.update(agencies).set({ ...patch, updatedAt: new Date() }).where(eq(agencies.id, match.id));
        Object.assign(match, patch);
        register(match);
      }
      ids.set(key, match.id);
    } else {
      const [created] = await db
        .insert(agencies)
        .values({ sfId: ref.sfId, code: ref.code, label: ref.label, name: parseAgencyLabel(ref.label).name })
        .returning({ id: agencies.id, sfId: agencies.sfId, code: agencies.code, label: agencies.label });
      register(created);
      ids.set(key, created.id);
    }
  }
  return ids;
}

async function resolveCustomers(db: Db, records: OrderRecord[]): Promise<Map<string, number>> {
  const refs = new Map<string, { sfId: string | null; name: string }>();
  for (const r of records) {
    const key = customerKey(r);
    if (key && !refs.has(key)) refs.set(key, { sfId: r.customerSfId, name: r.customerName ?? r.customerSfId! });
  }
  const ids = new Map<string, number>();
  if (refs.size === 0) return ids;

  const list = [...refs.values()];
  const sfIds = list.flatMap((c) => (c.sfId ? [c.sfId] : []));
  const names = list.flatMap((c) => (c.sfId ? [] : [c.name]));
  const conditions: SQL[] = [];
  if (sfIds.length > 0) conditions.push(inArray(customers.sfId, sfIds));
  if (names.length > 0) conditions.push(and(isNull(customers.sfId), inArray(customers.name, names))!);
  const known = await db
    .select({ id: customers.id, sfId: customers.sfId, name: customers.name })
    .from(customers)
    .where(or(...conditions));
  for (const c of known) {
    const key = c.sfId ? `sf:${c.sfId}` : `name:${c.name}`;
    const ref = refs.get(key);
    if (!ref) continue;
    if (c.sfId && ref.name !== c.name) {
      await db.update(customers).set({ name: ref.name, updatedAt: new Date() }).where(eq(customers.id, c.id));
    }
    ids.set(key, c.id);
  }

  const missing = [...refs].filter(([key]) => !ids.has(key)).map(([, ref]) => ref);
  for (const part of chunk(missing, 500)) {
    const created = await db
      .insert(customers)
      .values(part)
      .returning({ id: customers.id, sfId: customers.sfId, name: customers.name });
    for (const c of created) ids.set(c.sfId ? `sf:${c.sfId}` : `name:${c.name}`, c.id);
  }
  return ids;
}

async function resolveSellers(db: Db, records: OrderRecord[]): Promise<Map<string, number>> {
  const refs = new Map<string, string>();
  for (const r of records) {
    const key = sellerKey(r);
    if (key && !refs.has(key)) refs.set(key, r.createdBy!);
  }
  const ids = new Map<string, number>();
  if (refs.size === 0) return ids;
  const keys = [...refs.keys()];
  await db
    .insert(sellers)
    .values(keys.map((key) => ({ key, name: refs.get(key)! })))
    .onConflictDoNothing({ target: sellers.key });
  for (const part of chunk(keys)) {
    for (const s of await db.select({ id: sellers.id, key: sellers.key }).from(sellers).where(inArray(sellers.key, part))) {
      ids.set(s.key, s.id);
    }
  }
  return ids;
}

function chunk<T>(items: T[], size = 1000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
