/**
 * Monthly objectives. The user uploads one workbook per month; every upload
 * is kept (`imports`, dataset "objectives") and the month's objectives are
 * those of its latest upload. Deleting an upload brings the previous one back.
 *
 * Only the lines of the followed agencies are read. A user the file names
 * and the app does not know yet is created in their agency.
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, imports, indicators, objectives, sellerAliases, sellers, type ObjectivesImportMeta } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { aliasKey, loadSellerNames } from "@/features/sellers/identity";
import { endOfMonth, startOfMonth } from "@/lib/dates";
import { UserError } from "@/lib/form-state";
import { looseKey, normalizeLabel } from "@/lib/text";
import { indicatorName, indicatorOrder } from "./defaults";
import { ObjectivesFormatError, parseObjectives, type ObjectiveLine } from "./parse";

export const OBJECTIVES_DATASET = "objectives";

export interface ObjectivesRequest {
  file: Buffer;
  fileName: string | null;
  /** Any day of the month the objectives are for. */
  month: string;
}

export interface ObjectivesPreview {
  fileName: string | null;
  /** First day of the month. */
  month: string;
  sheet: string;
  /** Objectives read, in file order, under the name the app follows them ("PSP V" → "PSP"). */
  columns: string[];
  /** Lines of the followed agencies. */
  rows: { agency: string; seller: string; isNew: boolean; values: (number | null)[] }[];
  /** Lines of other agencies, left out. */
  ignored: number;
  warnings: string[];
  /** Upload in force for the month, which this one replaces. */
  replaces: { id: number; fileName: string | null; importedAt: string } | null;
  /** This file is already the upload in force for the month, and reads the same: there is nothing to save. */
  duplicateOf: { id: number; importedAt: string } | null;
}

export type ObjectivesOutcome =
  | { ok: true; committed: boolean; importId: number | null; preview: ObjectivesPreview }
  | { ok: false; error: string };

/** Thrown to roll the upload back: a preview, or a file that would change nothing. */
class Rollback extends Error {
  constructor(
    readonly result: Applied,
    readonly unchanged: boolean,
  ) {
    super("rolled back");
  }
}

/** True when two uploads give the same objectives to the same people. */
function sameContent(a: ObjectivesImportMeta, b: ObjectivesImportMeta): boolean {
  const flat = (meta: ObjectivesImportMeta) =>
    JSON.stringify([meta.columns, meta.rows.map((r) => [r.agency, r.agencyCode, r.seller, r.login, r.values])]);
  return flat(a) === flat(b);
}

interface Applied {
  importId: number;
  newUsers: Set<string>;
  /** Lines naming a user an earlier line already named: left out. */
  duplicates: Set<ObjectiveLine>;
  warnings: string[];
}

interface FollowedAgency {
  id: number;
  code: string | null;
  name: string;
}

async function followedAgencies(db: Db): Promise<FollowedAgency[]> {
  return db
    .select({ id: agencies.id, code: agencies.code, name: agencies.name })
    .from(agencies)
    .where(eq(agencies.isActive, true))
    .orderBy(asc(agencies.id));
}

/** Finds the followed agency of a line: by its « Code POS » when the file gives one, else by its name. */
function agencyResolver(followed: FollowedAgency[]) {
  const byCode = new Map(followed.flatMap((a) => (a.code ? [[a.code.toUpperCase(), a] as const] : [])));
  const byName = new Map<string, FollowedAgency[]>();
  for (const a of followed) byName.set(normalizeLabel(a.name), [...(byName.get(normalizeLabel(a.name)) ?? []), a]);
  return (line: { agency: string; agencyCode: string | null }): FollowedAgency | undefined => {
    const coded = line.agencyCode ? byCode.get(line.agencyCode.toUpperCase()) : undefined;
    if (coded) return coded;
    const named = byName.get(normalizeLabel(line.agency)) ?? [];
    return named.length === 1 ? named[0] : undefined;
  };
}

/**
 * Reads an objectives workbook and either previews it (`dryRun`, everything
 * rolled back) or saves it as the objectives of the month. Both paths run the
 * same code, so the preview states exactly what the upload will do.
 */
export async function runObjectivesImport(db: Db, request: ObjectivesRequest, { dryRun }: { dryRun: boolean }): Promise<ObjectivesOutcome> {
  const month = startOfMonth(request.month);
  let parsed;
  try {
    parsed = await parseObjectives(request.file);
  } catch (error) {
    if (error instanceof ObjectivesFormatError) return { ok: false, error: error.message };
    throw error;
  }

  const resolve = agencyResolver(await followedAgencies(db));
  const kept: { line: ObjectiveLine; agency: FollowedAgency }[] = [];
  for (const line of parsed.lines) {
    const agency = resolve(line);
    if (agency) kept.push({ line, agency });
  }
  if (kept.length === 0) {
    return {
      ok: false,
      error: "Aucune ligne de ce fichier ne concerne vos agences : vérifiez sa colonne « PDV » (ou « Code POS ») et l'onglet Agences.",
    };
  }

  // Two headers can name the same objective ("PSP" and "PSP V"): the first one counts.
  const warnings = [...parsed.warnings];
  const columnAt: number[] = [];
  const names: string[] = [];
  parsed.columns.forEach((column, c) => {
    const name = indicatorName(column);
    const first = names.findIndex((n) => looseKey(n) === looseKey(name));
    if (first >= 0) {
      warnings.push(`Les colonnes « ${parsed.columns[columnAt[first]]} » et « ${column} » désignent le même objectif ; la première est retenue.`);
    } else {
      columnAt.push(c);
      names.push(name);
    }
  });
  const meta: ObjectivesImportMeta = {
    kind: "objectives",
    columns: columnAt.map((c) => parsed.columns[c]),
    rows: kept.map(({ line }) => ({
      agency: line.agency,
      agencyCode: line.agencyCode,
      seller: line.seller,
      login: line.login,
      values: columnAt.map((c) => line.values[c]),
    })),
  };

  // The same file may hold the objectives of two months: the month is part of what was uploaded.
  const fileHash = createHash("sha256").update(`${month}\n`).update(request.file).digest("hex");
  const [sameFile] = await db
    .select({ id: imports.id, meta: imports.meta })
    .from(imports)
    .where(and(eq(imports.dataset, OBJECTIVES_DATASET), eq(imports.fileHash, fileHash)));
  const [previous] = await db
    .select({ id: imports.id, fileName: imports.fileName, importedAt: imports.importedAt })
    .from(imports)
    .where(and(eq(imports.dataset, OBJECTIVES_DATASET), eq(imports.periodStart, month)))
    .orderBy(desc(imports.importedAt), desc(imports.id))
    .limit(1);

  const inForce = previous ? { id: previous.id, fileName: previous.fileName, importedAt: previous.importedAt.toISOString() } : null;
  const preview = (applied: Applied, unchanged: boolean): ObjectivesPreview => ({
    fileName: request.fileName,
    month,
    sheet: parsed.sheet,
    columns: names,
    rows: kept.flatMap(({ line, agency }, i) =>
      applied.duplicates.has(line)
        ? []
        : [{ agency: agency.name, seller: line.seller, isNew: applied.newUsers.has(line.seller), values: meta.rows[i].values }],
    ),
    ignored: parsed.lines.length - kept.length,
    warnings: [...warnings, ...applied.warnings],
    replaces: unchanged ? null : inForce,
    duplicateOf: unchanged && inForce ? { id: inForce.id, importedAt: inForce.importedAt } : null,
  });

  try {
    const applied = await db.transaction(async (tx) => {
      const users = await applyUsers(tx, kept, month);
      const rows = meta.rows.filter((_, i) => !users.duplicates.has(kept[i].line));
      if (sameFile) {
        const stored = sameFile.meta && "kind" in sameFile.meta && sameFile.meta.kind === "objectives" ? sameFile.meta : null;
        if (sameFile.id === previous?.id && stored && sameContent(stored, { ...meta, rows })) {
          throw new Rollback({ importId: sameFile.id, ...users }, true);
        }
        // An earlier upload of this file (since replaced, or read differently then): this one takes its place in the history.
        await tx.delete(imports).where(eq(imports.id, sameFile.id));
      }
      const [created] = await tx
        .insert(imports)
        .values({
          dataset: OBJECTIVES_DATASET,
          fileName: request.fileName,
          fileHash,
          fileSize: request.file.length,
          periodStart: month,
          periodEnd: endOfMonth(month),
          capturedAt: new Date(),
          rowCount: rows.length,
          warnings: [...warnings, ...users.warnings],
          meta: { ...meta, rows },
          rawContent: request.file.toString("base64"),
        })
        .returning({ id: imports.id });
      await projectMonth(tx, month);
      const result: Applied = { importId: created.id, ...users };
      if (dryRun) throw new Rollback(result, false);
      return result;
    });
    return { ok: true, committed: true, importId: applied.importId, preview: preview(applied, false) };
  } catch (error) {
    if (error instanceof Rollback) {
      return { ok: true, committed: false, importId: error.unchanged ? error.result.importId : null, preview: preview(error.result, error.unchanged) };
    }
    throw error;
  }
}

/**
 * Makes sure every user of the file exists: creates the missing ones in
 * their agency, and completes the others (a login, an agency when they have
 * none). A user already attached elsewhere is not moved. A file of a past
 * month changes nobody: someone it alone names is kept for that month's
 * objectives without becoming a user of today.
 */
async function applyUsers(
  db: Db,
  kept: { line: ObjectiveLine; agency: FollowedAgency }[],
  month: string,
): Promise<Omit<Applied, "importId">> {
  const newUsers = new Set<string>();
  const duplicates = new Set<ObjectiveLine>();
  const warnings: string[] = [];
  // A file for a month older than the latest objectives is history: it must not change the users as they are today.
  const [{ latest }] = await db.select({ latest: sql<string | null>`max(${objectives.month})::text` }).from(objectives);
  const isHistory = latest != null && month < latest;

  const known = new Map(
    (await db
        .select({ id: sellers.id, name: sellers.name, login: sellers.login, agencyId: sellers.agencyId, isUser: sellers.isUser, isActive: sellers.isActive })
        .from(sellers)).map(
      (s) => [s.id, s],
    ),
  );
  const agencyNames = new Map((await db.select({ id: agencies.id, name: agencies.name }).from(agencies)).map((a) => [a.id, a.name]));
  const aliasIds = new Map(
    (await db.select({ key: sellerAliases.key, sellerId: sellerAliases.sellerId }).from(sellerAliases)).map((a) => [a.key, a.sellerId]),
  );
  const names = await loadSellerNames(db);
  const lineOf = new Map<number, ObjectiveLine>();

  for (const { line, agency } of kept) {
    // Same person: the same name, or the same words in another order ("PRÉNOM NOM" / "NOM PRÉNOM").
    let sellerId = aliasIds.get(aliasKey(line.seller));
    if (sellerId == null) {
      const same = names.match(line.seller);
      if (same.size > 0) [sellerId] = same;
      if (same.size > 1) {
        warnings.push(`Ligne ${line.row} : plusieurs utilisateurs correspondent à « ${line.seller} » ; fusionnez-les dans l'onglet Utilisateurs.`);
      }
    }
    const first = sellerId == null ? undefined : lineOf.get(sellerId);
    if (first) {
      warnings.push(`« ${first.seller} » (ligne ${first.row}) et « ${line.seller} » (ligne ${line.row}) désignent le même utilisateur ; la première ligne est retenue.`);
      duplicates.add(line);
      continue;
    }

    const user = sellerId == null ? undefined : known.get(sellerId);
    if (!user) {
      const values = isHistory
        ? { name: line.seller, login: line.login, agencyId: null, isUser: false, isActive: true }
        : { name: line.seller, login: line.login, agencyId: agency.id, isUser: true, isActive: true };
      [{ id: sellerId }] = await db.insert(sellers).values(values).returning({ id: sellers.id });
      known.set(sellerId, { id: sellerId, ...values });
      if (!isHistory) newUsers.add(line.seller);
    } else if (!isHistory) {
      const patch: Partial<typeof sellers.$inferInsert> = {};
      if (!user.isUser) patch.isUser = true;
      if (!user.isActive || user.agencyId == null) {
        patch.isActive = true;
        patch.agencyId = agency.id;
      } else if (user.agencyId !== agency.id) {
        warnings.push(
          `${user.name} est rattaché(e) à ${agencyNames.get(user.agencyId) ?? "une autre agence"} et le fichier le place à ${agency.name} : ` +
            `ses objectifs du mois sont suivis à ${agency.name}, son rattachement ne change pas.`,
        );
      }
      if (user.login == null && line.login) patch.login = line.login;
      if (Object.keys(patch).length > 0) {
        await db.update(sellers).set({ ...patch, updatedAt: new Date() }).where(eq(sellers.id, user.id));
        Object.assign(user, patch);
      }
    }
    lineOf.set(sellerId!, line);
    if (!aliasIds.has(aliasKey(line.seller))) {
      await db.insert(sellerAliases).values({ key: aliasKey(line.seller), label: line.seller, sellerId: sellerId! });
      aliasIds.set(aliasKey(line.seller), sellerId!);
    }
    names.add(line.seller, sellerId!);
  }
  return { newUsers, duplicates, warnings };
}

/** Rewrites the objectives of `month` from its latest upload (none left: the month has no objectives). */
async function projectMonth(db: Db, month: string): Promise<void> {
  await db.delete(objectives).where(eq(objectives.month, month));
  const [latest] = await db
    .select({ id: imports.id, meta: imports.meta })
    .from(imports)
    .where(and(eq(imports.dataset, OBJECTIVES_DATASET), eq(imports.periodStart, month)))
    .orderBy(desc(imports.importedAt), desc(imports.id))
    .limit(1);
  const meta = latest?.meta && "kind" in latest.meta && latest.meta.kind === "objectives" ? latest.meta : null;
  if (latest && meta) {
    const indicatorIds = new Map((await db.select({ id: indicators.id, name: indicators.name }).from(indicators)).map((i) => [looseKey(i.name), i.id]));
    const columnIds: number[] = [];
    for (const [position, column] of meta.columns.entries()) {
      const name = indicatorName(column);
      let id = indicatorIds.get(looseKey(name));
      if (id == null) {
        [{ id }] = await db
          .insert(indicators)
          .values({ name, sortOrder: indicatorOrder(name, position) })
          .returning({ id: indicators.id });
        indicatorIds.set(looseKey(name), id);
      }
      columnIds.push(id);
    }

    const resolve = agencyResolver(await followedAgencies(db));
    const aliasIds = new Map(
      (await db.select({ key: sellerAliases.key, sellerId: sellerAliases.sellerId }).from(sellerAliases)).map((a) => [a.key, a.sellerId]),
    );
    const names = await loadSellerNames(db);
    const written = new Set<number>();
    const values: (typeof objectives.$inferInsert)[] = [];
    for (const row of meta.rows) {
      // A user deleted since the upload has no objectives any more.
      const [sellerId] = aliasIds.has(aliasKey(row.seller)) ? [aliasIds.get(aliasKey(row.seller))!] : names.match(row.seller);
      if (sellerId == null || written.has(sellerId)) continue;
      written.add(sellerId);
      const agencyId = resolve(row)?.id ?? null;
      row.values.forEach((value, c) => {
        if (value != null) values.push({ month, sellerId, indicatorId: columnIds[c], agencyId, value, importId: latest.id });
      });
    }
    for (let i = 0; i < values.length; i += 500) await db.insert(objectives).values(values.slice(i, i + 500));
  }
  // An objective no month carries any more is no longer followed.
  await db.execute(sql`delete from ${indicators} i where not exists (select 1 from ${objectives} o where o.indicator_id = i.id)`);
}

export interface ObjectivesUpload {
  id: number;
  /** First day of the month. */
  month: string;
  fileName: string | null;
  importedAt: Date;
  /** Users the upload gives objectives to. */
  users: number;
  columns: string[];
  warnings: string[];
  /** True for the latest upload of its month: the one whose objectives apply. */
  inForce: boolean;
}

/** Every upload, most recent month first, and for a month the upload in force first. */
export async function listObjectivesUploads(db: Db): Promise<ObjectivesUpload[]> {
  const rows = await db
    .select({
      id: imports.id,
      month: imports.periodStart,
      fileName: imports.fileName,
      importedAt: imports.importedAt,
      users: imports.rowCount,
      warnings: imports.warnings,
      meta: imports.meta,
    })
    .from(imports)
    .where(eq(imports.dataset, OBJECTIVES_DATASET))
    .orderBy(desc(imports.periodStart), desc(imports.importedAt), desc(imports.id));
  const months = new Set<string>();
  return rows.map(({ meta, ...row }) => {
    const inForce = !months.has(row.month);
    months.add(row.month);
    return { ...row, columns: meta && "kind" in meta && meta.kind === "objectives" ? meta.columns.map(indicatorName) : [], inForce };
  });
}

/** Deletes an upload; its month goes back to the previous upload, or to no objectives. */
export async function deleteObjectivesUpload(db: Db, id: number): Promise<{ month: string; restored: boolean }> {
  return db.transaction(async (tx) => {
    const [target] = await tx
      .select({ month: imports.periodStart })
      .from(imports)
      .where(and(eq(imports.id, id), eq(imports.dataset, OBJECTIVES_DATASET)));
    if (!target) throw new UserError("Import introuvable.");
    await tx.delete(imports).where(eq(imports.id, id));
    await projectMonth(tx, target.month);
    const [left] = await tx.select({ id: objectives.id }).from(objectives).where(eq(objectives.month, target.month)).limit(1);
    return { month: target.month, restored: left != null };
  });
}

/** The workbook of an upload, as it was sent. */
export async function getObjectivesFile(db: Db, id: number): Promise<{ fileName: string | null; content: Buffer } | null> {
  const [row] = await db
    .select({ fileName: imports.fileName, rawContent: imports.rawContent })
    .from(imports)
    .where(and(eq(imports.id, id), eq(imports.dataset, OBJECTIVES_DATASET)));
  return row ? { fileName: row.fileName, content: Buffer.from(row.rawContent, "base64") } : null;
}

/** Months that have objectives, most recent first (first day of each month). */
export async function getObjectiveMonths(db: Db): Promise<string[]> {
  const rows = await queryRows<{ month: string }>(db, sql`select distinct o.month::text as month from ${objectives} o order by 1 desc`);
  return rows.map((r) => r.month);
}

export interface ObjectivesTable {
  month: string;
  columns: { id: number; name: string }[];
  /** One line per user, by agency then name; `values` follows `columns`. */
  rows: { sellerId: number; seller: string; agency: string | null; values: (number | null)[] }[];
  totals: (number | null)[];
  /** The upload these objectives come from. */
  upload: { id: number; fileName: string | null; importedAt: Date } | null;
}

/** The objectives in force for a month. */
export async function getObjectivesTable(db: Db, anyDay: string): Promise<ObjectivesTable> {
  const month = startOfMonth(anyDay);
  const cells = await queryRows<{ sellerId: number; seller: string; agency: string | null; indicatorId: number; value: number }>(
    db,
    sql`select o.seller_id as "sellerId", s.name as seller, a.name as agency, o.indicator_id as "indicatorId", o.value::float8 as value
        from ${objectives} o
        join ${sellers} s on s.id = o.seller_id
        left join ${agencies} a on a.id = o.agency_id
        where o.month = ${month}
        order by a.name nulls last, s.name`,
  );
  const used = new Set(cells.map((c) => c.indicatorId));
  const columns = (
    await db
      .select({ id: indicators.id, name: indicators.name })
      .from(indicators)
      .orderBy(asc(indicators.sortOrder), asc(indicators.name))
  ).filter((i) => used.has(i.id));
  const position = new Map(columns.map((c, i) => [c.id, i]));
  const rows = new Map<number, ObjectivesTable["rows"][number]>();
  const totals: (number | null)[] = columns.map(() => null);
  for (const cell of cells) {
    let row = rows.get(cell.sellerId);
    if (!row) rows.set(cell.sellerId, (row = { sellerId: cell.sellerId, seller: cell.seller, agency: cell.agency, values: columns.map(() => null) }));
    const c = position.get(cell.indicatorId)!;
    row.values[c] = cell.value;
    totals[c] = (totals[c] ?? 0) + cell.value;
  }
  const [upload] = await db
    .select({ id: imports.id, fileName: imports.fileName, importedAt: imports.importedAt })
    .from(imports)
    .where(and(eq(imports.dataset, OBJECTIVES_DATASET), eq(imports.periodStart, month)))
    .orderBy(desc(imports.importedAt), desc(imports.id))
    .limit(1);
  return { month, columns, rows: [...rows.values()], totals, upload: upload ?? null };
}
