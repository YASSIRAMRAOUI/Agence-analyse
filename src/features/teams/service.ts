/**
 * Other supervisors' teams: to see what a colleague's team did. The user
 * uploads that supervisor's team file for a month (the layout of the
 * objectives workbook: PDV, « DSM », Nom & Prénom, LOGIN, then one column per
 * objective). Its people are found in the daily report by their name, and
 * their sales are counted wherever they were made, under the PDV the file
 * gives them; the report's agency names cannot be matched to the file's.
 *
 * Nothing of the file becomes an agency, a user or an objective of the app:
 * it is kept as an upload (`imports`, dataset "team") and read again whenever
 * the tab is shown.
 */
import { createHash } from "node:crypto";
import { and, asc, between, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { imports, orders, plans, productTypes, sellerAliases, type TeamImportMeta } from "@/db/schema";
import { indicatorDefs, indicatorName, indicatorOrder } from "@/features/objectives/defaults";
import { ObjectivesFormatError, parseObjectives } from "@/features/objectives/parse";
import type { ObjectivesOutcome, ObjectivesPreview } from "@/features/objectives/service";
import { getCatalog, getCoveredDaysIn, type Sale, type SalesData } from "@/features/sales/queries";
import { aliasKey, loadSellerNames } from "@/features/sellers/identity";
import { monthProgress, WORKING_CALENDAR } from "@/features/tracking/calendar";
import { computeTracking, type ObjectiveRow, type OrderFact, type TrackingReport } from "@/features/tracking/compute";
import { isSale } from "@/features/tracking/rules";
import { endOfMonth, startOfMonth } from "@/lib/dates";
import { UserError } from "@/lib/form-state";
import { looseKey } from "@/lib/text";

export const TEAM_DATASET = "team";

/** The seller each person of a team is in the daily report; null for someone it does not name yet. */
async function findSellers(db: Db, names: readonly string[]): Promise<(number | null)[]> {
  const aliasIds = new Map((await db.select({ key: sellerAliases.key, sellerId: sellerAliases.sellerId }).from(sellerAliases)).map((a) => [a.key, a.sellerId]));
  const index = await loadSellerNames(db);
  const seen = new Set<number>();
  return names.map((name) => {
    const same = [...index.match(name)];
    const id = aliasIds.get(aliasKey(name)) ?? (same.length === 1 ? same[0] : null);
    // The same person on two lines counts once, on the first.
    if (id == null || seen.has(id)) return null;
    seen.add(id);
    return id;
  });
}

/**
 * Reads a team file and either previews it (`dryRun`) or keeps it as the team
 * of its supervisor for the month. The answer has the shape of an objectives
 * upload, so the same uploader shows it.
 */
export async function runTeamImport(
  db: Db,
  request: { file: Buffer; fileName: string | null; month: string },
  { dryRun }: { dryRun: boolean },
): Promise<ObjectivesOutcome> {
  const month = startOfMonth(request.month);
  let parsed;
  try {
    parsed = await parseObjectives(request.file);
  } catch (error) {
    if (error instanceof ObjectivesFormatError) return { ok: false, error: error.message };
    throw error;
  }
  const supervisor = parsed.lines.find((l) => l.supervisor)?.supervisor ?? request.fileName?.replace(/\.xlsx$/i, "") ?? "Équipe";
  const meta: TeamImportMeta = {
    kind: "team",
    supervisor,
    columns: parsed.columns,
    rows: parsed.lines.map((l) => ({ agency: l.agency, seller: l.seller, login: l.login, values: l.values })),
  };

  const found = await findSellers(db, meta.rows.map((r) => r.seller));
  const missing = meta.rows.filter((_, i) => found[i] == null).map((r) => r.seller);
  const warnings = [...parsed.warnings];
  if (missing.length > 0) {
    warnings.push(
      `${missing.length} personne(s) que le rapport quotidien ne nomme pas encore : leurs ventes comptent pour 0 (${missing.join(", ")}).`,
    );
  }

  const fileHash = createHash("sha256").update(`${month}\n`).update(request.file).digest("hex");
  const [duplicate] = await db
    .select({ id: imports.id, importedAt: imports.importedAt })
    .from(imports)
    .where(and(eq(imports.dataset, TEAM_DATASET), eq(imports.fileHash, fileHash)));
  const previous = (await listTeamUploads(db)).find((u) => u.month === month && looseKey(u.supervisor) === looseKey(supervisor));

  const preview: ObjectivesPreview = {
    fileName: request.fileName,
    month,
    sheet: parsed.sheet,
    columns: parsed.columns.map(indicatorName),
    rows: meta.rows.map((r) => ({ agency: r.agency, seller: r.seller, isNew: false, values: r.values })),
    ignored: 0,
    warnings,
    replaces: previous && !duplicate ? { id: previous.id, fileName: previous.fileName, importedAt: previous.importedAt.toISOString() } : null,
    duplicateOf: duplicate ? { id: duplicate.id, importedAt: duplicate.importedAt.toISOString() } : null,
  };
  if (duplicate || dryRun) return { ok: true, committed: false, importId: duplicate?.id ?? null, preview };

  const [created] = await db
    .insert(imports)
    .values({
      dataset: TEAM_DATASET,
      fileName: request.fileName,
      fileHash,
      fileSize: request.file.length,
      periodStart: month,
      periodEnd: endOfMonth(month),
      capturedAt: new Date(),
      rowCount: meta.rows.length,
      warnings,
      meta,
      rawContent: request.file.toString("base64"),
    })
    .returning({ id: imports.id });
  return { ok: true, committed: true, importId: created.id, preview };
}

export interface TeamUpload {
  id: number;
  supervisor: string;
  /** First day of the month. */
  month: string;
  fileName: string | null;
  importedAt: Date;
}

/** Every team upload, the most recent first. */
export async function listTeamUploads(db: Db): Promise<TeamUpload[]> {
  const rows = await db
    .select({ id: imports.id, month: imports.periodStart, fileName: imports.fileName, importedAt: imports.importedAt, meta: imports.meta })
    .from(imports)
    .where(eq(imports.dataset, TEAM_DATASET))
    .orderBy(desc(imports.importedAt), desc(imports.id));
  return rows.map(({ meta, ...row }) => ({ ...row, supervisor: meta && "kind" in meta && meta.kind === "team" ? meta.supervisor : (row.fileName ?? "Équipe") }));
}

/** The team file in force for each supervisor and month: the latest uploaded. */
export function teamsInForce(uploads: readonly TeamUpload[]): TeamUpload[] {
  const seen = new Set<string>();
  return uploads.filter((u) => {
    const key = `${looseKey(u.supervisor)}|${u.month}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function deleteTeamUpload(db: Db, id: number): Promise<void> {
  const deleted = await db
    .delete(imports)
    .where(and(eq(imports.id, id), eq(imports.dataset, TEAM_DATASET)))
    .returning({ id: imports.id });
  if (deleted.length === 0) throw new UserError("Fichier introuvable.");
}

export interface TeamView {
  supervisor: string;
  month: string;
  /** The team's sales, its PDV standing for agencies, up to the last day with a report. */
  sales: SalesData;
  /** The month against the team's objectives. */
  report: TrackingReport;
  /** People of the file the daily report does not name yet. */
  missing: string[];
}

/** What the team of an upload did in its month. */
export async function getTeamView(db: Db, uploadId: number): Promise<TeamView | null> {
  const [upload] = await db
    .select({ month: imports.periodStart, meta: imports.meta })
    .from(imports)
    .where(and(eq(imports.id, uploadId), eq(imports.dataset, TEAM_DATASET)));
  const meta = upload?.meta && "kind" in upload.meta && upload.meta.kind === "team" ? upload.meta : null;
  if (!upload || !meta) return null;
  const month = upload.month;
  const coveredDays = await getCoveredDaysIn(db, { from: month, to: endOfMonth(month) });
  const lastDay = coveredDays.at(-1) ?? null;

  // Each PDV of the file stands for an agency; people the report does not name get an id of their own.
  const agencyNames = [...new Set(meta.rows.map((r) => r.agency))];
  const agencies = agencyNames.map((name, i) => ({ id: -(i + 1), code: null, name }));
  const agencyOf = (name: string) => -(agencyNames.indexOf(name) + 1);
  const found = await findSellers(db, meta.rows.map((r) => r.seller));
  const people = meta.rows.map((r, i) => ({ ...r, id: found[i] ?? -(1000 + i), agencyId: agencyOf(r.agency) }));
  const agencyOfSeller = new Map(people.map((p) => [p.id, p.agencyId]));
  const sellerIds = found.filter((id): id is number => id != null);

  const { types, plans: planRows, offers, classify } = await getCatalog(db);
  const sales: Sale[] = [];
  const facts: OrderFact[] = [];
  if (lastDay && sellerIds.length > 0) {
    const rows = await db
      .select({ day: orders.startDate, sellerId: orders.sellerId, orderType: orders.orderType, migrationType: orders.migrationType, offer: orders.offer })
      .from(orders)
      .where(and(isNull(orders.removedAt), between(orders.startDate, month, lastDay), inArray(orders.sellerId, sellerIds)));
    for (const row of rows) {
      const agencyId = agencyOfSeller.get(row.sellerId!)!;
      const line = row.offer ? classify(row.offer) : undefined;
      facts.push({ ...row, agencyId, productTypeId: line?.typeId ?? null, planId: line?.planId ?? null });
      if (line && isSale(row.migrationType)) {
        sales.push({ day: row.day, agencyId, sellerId: row.sellerId, typeId: line.typeId, planId: line.planId, offerId: line.id });
      }
    }
  }
  const sellers = people.map((p) => ({ id: p.id, name: p.seller, login: p.login, agencyId: p.agencyId, isActive: true }));

  // The objectives of the file, one indicator per column (a column naming an objective already read is left out).
  const indicatorRows: { id: number; name: string; sortOrder: number }[] = [];
  const columnIndicator = meta.columns.map((column, position) => {
    const name = indicatorName(column);
    if (indicatorRows.some((i) => looseKey(i.name) === looseKey(name))) return null;
    const id = indicatorRows.length + 1;
    indicatorRows.push({ id, name, sortOrder: indicatorOrder(name, position) });
    return id;
  });
  const objectives: ObjectiveRow[] = [];
  people.forEach((p, i) => {
    if (found[i] == null && people.slice(0, i).some((q) => q.seller === p.seller)) return;
    p.values.forEach((value, c) => {
      const indicatorId = columnIndicator[c];
      if (indicatorId != null && value != null) objectives.push({ id: objectives.length + 1, sellerId: p.id, indicatorId, agencyId: p.agencyId, value });
    });
  });
  const typeRows = await db.select({ id: productTypes.id, name: productTypes.name, sortOrder: productTypes.sortOrder }).from(productTypes).orderBy(asc(productTypes.sortOrder));
  const planSorted = await db.select({ id: plans.id, productTypeId: plans.productTypeId, name: plans.name, sortOrder: plans.sortOrder }).from(plans);

  const report = computeTracking({
    progress: monthProgress(month, lastDay, WORKING_CALENDAR),
    calendar: WORKING_CALENDAR,
    indicators: indicatorDefs(indicatorRows, typeRows, planSorted),
    agencies,
    sellers,
    objectives,
    facts,
    coveredDays: new Set(coveredDays),
    productTypes: typeRows,
    plans: planSorted,
  });

  return {
    supervisor: meta.supervisor,
    month,
    sales: {
      range: { from: month, to: lastDay ?? month },
      agencies,
      types,
      plans: planRows,
      offers,
      sellers,
      sales,
      unknownOffers: [],
      coveredDays,
    },
    report,
    missing: people.filter((_, i) => found[i] == null).map((p) => p.seller),
  };
}

/** Months a supervisor has a team file for, the most recent first. */
export function teamMonths(uploads: readonly TeamUpload[], supervisor: string): string[] {
  return [...new Set(uploads.filter((u) => looseKey(u.supervisor) === looseKey(supervisor)).map((u) => u.month))].sort().reverse();
}
