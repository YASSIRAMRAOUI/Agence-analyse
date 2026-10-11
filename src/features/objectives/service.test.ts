import { asc, count, eq, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { writeXlsx, type XlsxCell } from "../../../tests/helpers/xlsx";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { agencies, imports, indicators, objectives, sellerAliases, sellers } from "@/db/schema";
import { saveAgency } from "@/features/agencies/service";
import { listUsers } from "@/features/sellers/service";
import { resolveSellerNames } from "@/features/sellers/identity";
import { UserError } from "@/lib/form-state";
import {
  deleteObjectivesUpload,
  getObjectiveMonths,
  getObjectivesFile,
  getObjectivesTable,
  listObjectivesUploads,
  OBJECTIVES_DATASET,
  runObjectivesImport,
} from "./service";

const SEPTEMBER = "2026-09-01";
const OCTOBER = "2026-10-01";
const NOVEMBER = "2026-11-01";

const HEADER = ["PDV", "Code POS", "Nom & Prénom", "LOGIN", "PSP V", "I-DAR", "FTTH"];

function workbook(lines: XlsxCell[][], header: XlsxCell[] = HEADER): Buffer {
  return writeXlsx([{ sheet: "Objectifs", rows: [header, ...lines] }]);
}

/** Three users over the two followed agencies. */
const BASE = workbook([
  ["NORD", "N1", "SARA ALAMI", "s.alami", 50, 5, 2],
  ["NORD", "N1", "OMAR BENNANI", "o.bennani", 40, 4, null],
  ["SUD", "S1", "LINA CHRAIBI", null, 30, null, 1],
]);
const BASE_OBJECTIVES = [
  "LINA CHRAIBI · FTTH @ SUD = 1",
  "LINA CHRAIBI · PSP @ SUD = 30",
  "OMAR BENNANI · I-DAR @ NORD = 4",
  "OMAR BENNANI · PSP @ NORD = 40",
  "SARA ALAMI · FTTH @ NORD = 2",
  "SARA ALAMI · I-DAR @ NORD = 5",
  "SARA ALAMI · PSP @ NORD = 50",
];

/** A second version of the month: one user less, one more, other values and no I-DAR. */
const REVISED = workbook(
  [
    ["NORD", "N1", "SARA ALAMI", null, 60, 2],
    ["SUD", "S1", "YANIS DRISSI", "y.drissi", 25, null],
  ],
  ["PDV", "Code POS", "Nom & Prénom", "LOGIN", "PSP V", "FTTH"],
);
const REVISED_OBJECTIVES = ["SARA ALAMI · FTTH @ NORD = 2", "SARA ALAMI · PSP @ NORD = 60", "YANIS DRISSI · PSP @ SUD = 25"];

describe("monthly objectives", () => {
  let handle: DatabaseHandle;
  let db: Db;
  let nord: number;
  let sud: number;

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
  });
  afterAll(async () => {
    await handle?.close();
  });
  beforeEach(async () => {
    await db.execute(sql`truncate table ${imports}, ${agencies}, ${sellers}, ${indicators} restart identity cascade`);
    nord = await saveAgency(db, null, { code: "N1", name: "NORD" });
    sud = await saveAgency(db, null, { code: "S1", name: "SUD" });
  });

  const rowCount = async (table: PgTable) => (await db.select({ n: count() }).from(table))[0].n;
  const counts = async () => ({
    imports: await rowCount(imports),
    sellers: await rowCount(sellers),
    aliases: await rowCount(sellerAliases),
    indicators: await rowCount(indicators),
    objectives: await rowCount(objectives),
  });

  /** Saves a workbook as the objectives of a month; the upload must be accepted. */
  async function upload(file: Buffer, month = OCTOBER, fileName = "objectifs.xlsx") {
    const outcome = await runObjectivesImport(db, { file, fileName, month }, { dryRun: false });
    if (!outcome.ok) throw new Error(outcome.error);
    return outcome;
  }

  /** The objectives of a month, one sorted line each: "USER · OBJECTIVE @ AGENCY = value". */
  async function objectivesOf(month: string): Promise<string[]> {
    const rows = await db
      .select({ seller: sellers.name, indicator: indicators.name, agency: agencies.name, value: objectives.value })
      .from(objectives)
      .innerJoin(sellers, eq(sellers.id, objectives.sellerId))
      .innerJoin(indicators, eq(indicators.id, objectives.indicatorId))
      .leftJoin(agencies, eq(agencies.id, objectives.agencyId))
      .where(eq(objectives.month, month));
    return rows.map((r) => `${r.seller} · ${r.indicator} @ ${r.agency} = ${r.value}`).sort();
  }

  const users = () =>
    db
      .select({ name: sellers.name, agencyId: sellers.agencyId, login: sellers.login, isActive: sellers.isActive })
      .from(sellers)
      .orderBy(asc(sellers.name));

  const indicatorNames = async () =>
    (await db.select({ name: indicators.name }).from(indicators).orderBy(asc(indicators.sortOrder))).map((i) => i.name);

  it("previews without writing anything", async () => {
    const outcome = await runObjectivesImport(db, { file: BASE, fileName: "objectifs.xlsx", month: "2026-10-15" }, { dryRun: true });
    expect(outcome).toEqual({
      ok: true,
      committed: false,
      importId: null,
      preview: {
        fileName: "objectifs.xlsx",
        month: OCTOBER,
        sheet: "Objectifs",
        columns: ["PSP", "I-DAR", "FTTH"],
        rows: [
          { agency: "NORD", seller: "SARA ALAMI", isNew: true, values: [50, 5, 2] },
          { agency: "NORD", seller: "OMAR BENNANI", isNew: true, values: [40, 4, null] },
          { agency: "SUD", seller: "LINA CHRAIBI", isNew: true, values: [30, null, 1] },
        ],
        ignored: 0,
        warnings: [],
        replaces: null,
        duplicateOf: null,
      },
    });
    expect(await counts()).toEqual({ imports: 0, sellers: 0, aliases: 0, indicators: 0, objectives: 0 });
  });

  it("saves the upload, the missing users, the indicators and the objectives", async () => {
    const outcome = await upload(BASE);
    expect(outcome.committed).toBe(true);

    const [stored] = await db.select().from(imports);
    expect(stored).toMatchObject({
      id: outcome.importId,
      dataset: OBJECTIVES_DATASET,
      fileName: "objectifs.xlsx",
      fileSize: BASE.length,
      periodStart: OCTOBER,
      periodEnd: "2026-10-31",
      rowCount: 3,
      warnings: [],
    });
    // Every missing user is created in the agency of their line, with their login and the name the file gives them.
    expect(await users()).toEqual([
      { name: "LINA CHRAIBI", agencyId: sud, login: null, isActive: true },
      { name: "OMAR BENNANI", agencyId: nord, login: "o.bennani", isActive: true },
      { name: "SARA ALAMI", agencyId: nord, login: "s.alami", isActive: true },
    ]);
    const aliases = await db
      .select({ key: sellerAliases.key, label: sellerAliases.label, seller: sellers.name })
      .from(sellerAliases)
      .innerJoin(sellers, eq(sellers.id, sellerAliases.sellerId))
      .orderBy(asc(sellerAliases.key));
    expect(aliases).toEqual([
      { key: "LINA CHRAIBI", label: "LINA CHRAIBI", seller: "LINA CHRAIBI" },
      { key: "OMAR BENNANI", label: "OMAR BENNANI", seller: "OMAR BENNANI" },
      { key: "SARA ALAMI", label: "SARA ALAMI", seller: "SARA ALAMI" },
    ]);
    expect(await indicatorNames()).toEqual(["PSP", "I-DAR", "FTTH"]);
    // A blank cell is no objective.
    expect(await objectivesOf(OCTOBER)).toEqual(BASE_OBJECTIVES);
    const sources = await db.selectDistinct({ importId: objectives.importId }).from(objectives);
    expect(sources).toEqual([{ importId: outcome.importId }]);
  });

  it("completes the users it already knows instead of creating them again", async () => {
    // Known from a daily report: no agency, no login.
    await resolveSellerNames(db, ["Sara Alami"]);
    // Removed from the users, with a login of their own.
    await db.insert(sellers).values({ name: "OMAR BENNANI", agencyId: sud, login: "omar.b", isActive: false });

    const outcome = await upload(BASE);
    expect(outcome.preview.rows.map((r) => [r.seller, r.isNew])).toEqual([
      ["SARA ALAMI", false],
      ["OMAR BENNANI", false],
      ["LINA CHRAIBI", true],
    ]);
    expect(await users()).toEqual([
      { name: "LINA CHRAIBI", agencyId: sud, login: null, isActive: true },
      { name: "OMAR BENNANI", agencyId: nord, login: "omar.b", isActive: true },
      { name: "Sara Alami", agencyId: nord, login: "s.alami", isActive: true },
    ]);
    expect(await objectivesOf(OCTOBER)).toHaveLength(BASE_OBJECTIVES.length);
  });

  it("ignores the lines of agencies that are not followed, and counts them", async () => {
    await db.insert(agencies).values({ code: "O1", label: "OUEST", name: "OUEST", isActive: false });
    const outcome = await upload(
      workbook([
        ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
        ["OUEST", "O1", "YANIS DRISSI", null, 20, 2, 1],
        ["EST", "E1", "NORA FILALI", null, 10, 1, 1],
      ]),
    );
    expect(outcome.preview.ignored).toBe(2);
    expect(outcome.preview.rows.map((r) => r.seller)).toEqual(["SARA ALAMI"]);
    expect((await users()).map((u) => u.name)).toEqual(["SARA ALAMI"]);
    expect(await objectivesOf(OCTOBER)).toEqual(["SARA ALAMI · FTTH @ NORD = 2", "SARA ALAMI · I-DAR @ NORD = 5", "SARA ALAMI · PSP @ NORD = 50"]);
    expect((await listObjectivesUploads(db)).map((u) => u.users)).toEqual([1]);
  });

  it("finds the agency of a line by its code, else by its name", async () => {
    const outcome = await upload(
      workbook(
        [
          ["Point de vente du nord", "n 1", "SARA ALAMI", 50],
          ["sud", null, "OMAR BENNANI", 40],
          ["Nord", "X9", "LINA CHRAIBI", 30],
        ],
        ["PDV", "Code POS", "Nom & Prénom", "PSP"],
      ),
    );
    expect(outcome.preview.rows.map((r) => [r.seller, r.agency])).toEqual([
      ["SARA ALAMI", "NORD"],
      ["OMAR BENNANI", "SUD"],
      ["LINA CHRAIBI", "NORD"],
    ]);
    expect(outcome.preview.ignored).toBe(0);
  });

  it("refuses a file without any line for the followed agencies", async () => {
    const file = workbook([["OUEST", "O1", "YANIS DRISSI", null, 20, 2, 1]]);
    const outcome = await runObjectivesImport(db, { file, fileName: "ouest.xlsx", month: OCTOBER }, { dryRun: false });
    expect(outcome).toEqual({ ok: false, error: expect.stringMatching(/^Aucune ligne de ce fichier ne concerne vos agences/) });
    expect(await counts()).toEqual({ imports: 0, sellers: 0, aliases: 0, indicators: 0, objectives: 0 });
  });

  it("reports a file it cannot read as an error of the upload", async () => {
    const outcome = await runObjectivesImport(db, { file: Buffer.from("PDV;PSP"), fileName: "objectifs.csv", month: OCTOBER }, { dryRun: false });
    expect(outcome).toEqual({ ok: false, error: expect.stringMatching(/^Fichier illisible/) });
    expect(await rowCount(imports)).toBe(0);
  });

  it("recognises a file already uploaded for the month, and accepts it for another month", async () => {
    const first = await upload(BASE);
    for (const dryRun of [true, false]) {
      const again = await runObjectivesImport(db, { file: BASE, fileName: "copie.xlsx", month: "2026-10-20" }, { dryRun });
      expect(again).toMatchObject({ ok: true, committed: false, importId: first.importId });
      if (!again.ok) return;
      expect(again.preview.duplicateOf).toEqual({ id: first.importId, importedAt: expect.any(String) });
      expect(again.preview.replaces).toBeNull();
    }
    expect(await counts()).toEqual({ imports: 1, sellers: 3, aliases: 3, indicators: 3, objectives: 7 });

    const november = await upload(BASE, NOVEMBER);
    expect(november.committed).toBe(true);
    expect(november.preview).toMatchObject({ month: NOVEMBER, duplicateOf: null, replaces: null });
    expect(november.preview.rows.some((r) => r.isNew)).toBe(false);
    expect(await objectivesOf(NOVEMBER)).toEqual(BASE_OBJECTIVES);
    expect(await objectivesOf(OCTOBER)).toEqual(BASE_OBJECTIVES);
    expect(await getObjectiveMonths(db)).toEqual([NOVEMBER, OCTOBER]);
    expect(await counts()).toEqual({ imports: 2, sellers: 3, aliases: 3, indicators: 3, objectives: 14 });
  });

  it("accepts again a file that was replaced: it becomes the upload in force", async () => {
    const first = await upload(BASE, OCTOBER, "v1.xlsx");
    const second = await upload(REVISED, OCTOBER, "v2.xlsx");

    const back = await upload(BASE, OCTOBER, "v1.xlsx");
    expect(back.committed).toBe(true);
    expect(back.preview).toMatchObject({ duplicateOf: null, replaces: { id: second.importId, fileName: "v2.xlsx" } });
    expect(await objectivesOf(OCTOBER)).toEqual(BASE_OBJECTIVES);
    // Its earlier copy left the history: one line per file, the latest first.
    expect((await listObjectivesUploads(db)).map((u) => [u.id, u.fileName, u.inForce])).toEqual([
      [back.importId, "v1.xlsx", true],
      [second.importId, "v2.xlsx", false],
    ]);
    expect(back.importId).not.toBe(first.importId);
  });

  it("reads again the file in force when it would now be read differently", async () => {
    // EST is not followed yet: its line is left out.
    const file = workbook([
      ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
      ["EST", "E1", "NORA FILALI", null, 20, 2, 1],
    ]);
    const first = await upload(file);
    expect(first.preview).toMatchObject({ ignored: 1 });

    await saveAgency(db, null, { code: "E1", name: "EST" });
    const again = await upload(file);
    expect(again.committed).toBe(true);
    expect(again.preview).toMatchObject({ ignored: 0, duplicateOf: null });
    expect(await objectivesOf(OCTOBER)).toEqual(expect.arrayContaining(["NORA FILALI · PSP @ EST = 20", "SARA ALAMI · PSP @ NORD = 50"]));
    expect(await listObjectivesUploads(db)).toHaveLength(1);
  });

  it("keeps the objectives of a user whose name also appears on another agency's line", async () => {
    const outcome = await upload(
      workbook([
        // An agency that is not followed, listed first.
        ["OUEST", "O1", "SARA ALAMI", null, 99, 9, 9],
        ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
      ]),
    );
    expect(outcome.preview).toMatchObject({ ignored: 1, warnings: [] });
    expect(await objectivesOf(OCTOBER)).toEqual(["SARA ALAMI · FTTH @ NORD = 2", "SARA ALAMI · I-DAR @ NORD = 5", "SARA ALAMI · PSP @ NORD = 50"]);
  });

  it("replaces the objectives of the month with those of a second upload", async () => {
    const first = await upload(BASE, OCTOBER, "v1.xlsx");
    const second = await upload(REVISED, OCTOBER, "v2.xlsx");
    expect(second.committed).toBe(true);
    expect(second.preview.replaces).toEqual({ id: first.importId, fileName: "v1.xlsx", importedAt: expect.any(String) });
    expect(second.preview.rows.map((r) => [r.seller, r.isNew])).toEqual([
      ["SARA ALAMI", false],
      ["YANIS DRISSI", true],
    ]);

    // The values of the first upload are gone, including those of users and objectives the second one does not name.
    expect(await objectivesOf(OCTOBER)).toEqual(REVISED_OBJECTIVES);
    expect(await indicatorNames()).toEqual(["PSP", "FTTH"]);
    // Its users stay.
    expect((await users()).map((u) => u.name)).toEqual(["LINA CHRAIBI", "OMAR BENNANI", "SARA ALAMI", "YANIS DRISSI"]);
  });

  it("lists every upload and marks the latest of each month as in force", async () => {
    const september = await upload(BASE, SEPTEMBER, "septembre.xlsx");
    const first = await upload(BASE, OCTOBER, "v1.xlsx");
    const second = await upload(REVISED, OCTOBER, "v2.xlsx");

    const uploads = await listObjectivesUploads(db);
    expect(uploads.map((u) => [u.id, u.month, u.fileName, u.users, u.inForce])).toEqual([
      [second.importId, OCTOBER, "v2.xlsx", 2, true],
      [first.importId, OCTOBER, "v1.xlsx", 3, false],
      [september.importId, SEPTEMBER, "septembre.xlsx", 3, true],
    ]);
    expect(uploads.map((u) => u.columns)).toEqual([
      ["PSP", "FTTH"],
      ["PSP", "I-DAR", "FTTH"],
      ["PSP", "I-DAR", "FTTH"],
    ]);
    expect(uploads.every((u) => u.importedAt instanceof Date && u.warnings.length === 0)).toBe(true);
    // The daily reports are another history.
    await db.insert(imports).values(dailyReport());
    expect(await listObjectivesUploads(db)).toHaveLength(3);
  });

  it("goes back to the previous upload when the latest one is deleted", async () => {
    const first = await upload(BASE, OCTOBER, "v1.xlsx");
    const second = await upload(REVISED, OCTOBER, "v2.xlsx");

    expect(await deleteObjectivesUpload(db, second.importId!)).toEqual({ month: OCTOBER, restored: true });
    expect(await objectivesOf(OCTOBER)).toEqual(BASE_OBJECTIVES);
    expect(await indicatorNames()).toEqual(["PSP", "I-DAR", "FTTH"]);
    expect(await db.selectDistinct({ importId: objectives.importId }).from(objectives)).toEqual([{ importId: first.importId }]);
    expect((await listObjectivesUploads(db)).map((u) => [u.id, u.inForce])).toEqual([[first.importId, true]]);
    // The user the deleted upload created stays, without objectives.
    expect((await users()).map((u) => u.name)).toContain("YANIS DRISSI");
  });

  it("changes nothing when a replaced upload is deleted", async () => {
    const first = await upload(BASE, OCTOBER, "v1.xlsx");
    await upload(REVISED, OCTOBER, "v2.xlsx");

    expect(await deleteObjectivesUpload(db, first.importId!)).toEqual({ month: OCTOBER, restored: true });
    expect(await objectivesOf(OCTOBER)).toEqual(REVISED_OBJECTIVES);
    expect((await listObjectivesUploads(db)).map((u) => [u.fileName, u.inForce])).toEqual([["v2.xlsx", true]]);
  });

  it("leaves the month without objectives once its last upload is deleted", async () => {
    const only = await upload(BASE);
    expect(await deleteObjectivesUpload(db, only.importId!)).toEqual({ month: OCTOBER, restored: false });
    // The indicators nobody has an objective for are no longer followed; the users stay.
    expect(await counts()).toEqual({ imports: 0, sellers: 3, aliases: 3, indicators: 0, objectives: 0 });
    expect(await getObjectiveMonths(db)).toEqual([]);
    expect(await listObjectivesUploads(db)).toEqual([]);
  });

  it("keeps the indicators another month still carries", async () => {
    const october = await upload(BASE, OCTOBER);
    await upload(workbook([["NORD", "N1", "SARA ALAMI", 55]], ["PDV", "Code POS", "Nom & Prénom", "PSP V"]), NOVEMBER);

    await deleteObjectivesUpload(db, october.importId!);
    expect(await indicatorNames()).toEqual(["PSP"]);
    expect(await objectivesOf(NOVEMBER)).toEqual(["SARA ALAMI · PSP @ NORD = 55"]);
    expect(await getObjectiveMonths(db)).toEqual([NOVEMBER]);
  });

  it("does not bring back the objectives of a user deleted since the upload", async () => {
    await upload(BASE, OCTOBER, "v1.xlsx");
    const second = await upload(REVISED, OCTOBER, "v2.xlsx");
    await db.delete(sellers).where(eq(sellers.name, "OMAR BENNANI"));

    await deleteObjectivesUpload(db, second.importId!);
    expect(await objectivesOf(OCTOBER)).toEqual(BASE_OBJECTIVES.filter((line) => !line.startsWith("OMAR BENNANI")));
    expect((await users()).map((u) => u.name)).not.toContain("OMAR BENNANI");
  });

  it("refuses to delete an upload that does not exist, or a daily report", async () => {
    await expect(deleteObjectivesUpload(db, 999)).rejects.toBeInstanceOf(UserError);
    const [report] = await db.insert(imports).values(dailyReport()).returning({ id: imports.id });
    await expect(deleteObjectivesUpload(db, report.id)).rejects.toThrow("Import introuvable.");
    expect(await rowCount(imports)).toBe(1);
    expect(await getObjectivesFile(db, report.id)).toBeNull();
  });

  it("does not move a user the file places in another followed agency, but follows the month there", async () => {
    await upload(BASE, SEPTEMBER);
    const outcome = await upload(workbook([["SUD", "S1", "SARA ALAMI", "autre.login", 70, 7, 3]]), OCTOBER);
    const warning =
      "SARA ALAMI est rattaché(e) à NORD et le fichier le place à SUD : ses objectifs du mois sont suivis à SUD, son rattachement ne change pas.";
    expect(outcome.preview.warnings).toEqual([warning]);
    expect(outcome.preview.rows).toEqual([{ agency: "SUD", seller: "SARA ALAMI", isNew: false, values: [70, 7, 3] }]);

    const [sara] = await db.select({ agencyId: sellers.agencyId, login: sellers.login }).from(sellers).where(eq(sellers.name, "SARA ALAMI"));
    expect(sara).toEqual({ agencyId: nord, login: "s.alami" });
    expect(await objectivesOf(OCTOBER)).toEqual(["SARA ALAMI · FTTH @ SUD = 3", "SARA ALAMI · I-DAR @ SUD = 7", "SARA ALAMI · PSP @ SUD = 70"]);
    expect(await objectivesOf(SEPTEMBER)).toEqual(BASE_OBJECTIVES);
    // The warning is kept with the upload.
    expect((await listObjectivesUploads(db))[0].warnings).toEqual([warning]);
  });

  it("recognises a user written with the same words in another order", async () => {
    const [known] = (await resolveSellerNames(db, ["Sara Alami"])).values();
    const outcome = await upload(workbook([["NORD", "N1", "ALAMI SARA", "s.alami", 50, 5, 2]]));
    expect(outcome.preview.rows).toEqual([{ agency: "NORD", seller: "ALAMI SARA", isNew: false, values: [50, 5, 2] }]);
    expect(outcome.preview.warnings).toEqual([]);

    expect(await db.select({ id: sellers.id, name: sellers.name, agencyId: sellers.agencyId, login: sellers.login }).from(sellers)).toEqual([
      { id: known, name: "Sara Alami", agencyId: nord, login: "s.alami" },
    ]);
    // The spelling of the file becomes one of their names.
    const aliases = await db.select({ key: sellerAliases.key, sellerId: sellerAliases.sellerId }).from(sellerAliases).orderBy(asc(sellerAliases.key));
    expect(aliases).toEqual([
      { key: "ALAMI SARA", sellerId: known },
      { key: "SARA ALAMI", sellerId: known },
    ]);
    expect(await objectivesOf(OCTOBER)).toEqual(["Sara Alami · FTTH @ NORD = 2", "Sara Alami · I-DAR @ NORD = 5", "Sara Alami · PSP @ NORD = 50"]);
  });

  it("keeps the first of two lines that name the same user in another order", async () => {
    const outcome = await upload(
      workbook([
        ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
        ["SUD", "S1", "ALAMI SARA", null, 99, 9, 9],
      ]),
    );
    expect(outcome.preview.warnings).toEqual([
      "« SARA ALAMI » (ligne 2) et « ALAMI SARA » (ligne 3) désignent le même utilisateur ; la première ligne est retenue.",
    ]);
    expect(await users()).toEqual([{ name: "SARA ALAMI", agencyId: nord, login: null, isActive: true }]);
    expect(await objectivesOf(OCTOBER)).toEqual(["SARA ALAMI · FTTH @ NORD = 2", "SARA ALAMI · I-DAR @ NORD = 5", "SARA ALAMI · PSP @ NORD = 50"]);
  });

  it("does not change the existing users for a month older than the latest objectives", async () => {
    await upload(BASE, OCTOBER);
    await db.insert(sellers).values({ name: "YANIS DRISSI", isActive: false });
    const file = workbook([
      // Attached to NORD today.
      ["SUD", "S1", "SARA ALAMI", "autre.login", 45, 4, 1],
      // Without login today.
      ["SUD", "S1", "LINA CHRAIBI", "l.chraibi", 25, 2, 1],
      // Removed from the users since.
      ["NORD", "N1", "YANIS DRISSI", "y.drissi", 15, 1, 1],
      // Unknown: kept for the objectives of that month, without becoming a user of today.
      ["NORD", "N1", "NORA FILALI", "n.filali", 10, 1, 1],
    ]);

    const past = await upload(file, SEPTEMBER);
    expect(past.preview.warnings).toEqual([]);
    expect(past.preview.rows.map((r) => [r.seller, r.isNew])).toEqual([
      ["SARA ALAMI", false],
      ["LINA CHRAIBI", false],
      ["YANIS DRISSI", false],
      ["NORA FILALI", false],
    ]);
    expect((await listUsers(db)).map((u) => u.name)).toEqual(["LINA CHRAIBI", "OMAR BENNANI", "SARA ALAMI"]);
    expect(await users()).toEqual([
      { name: "LINA CHRAIBI", agencyId: sud, login: null, isActive: true },
      { name: "NORA FILALI", agencyId: null, login: "n.filali", isActive: true },
      { name: "OMAR BENNANI", agencyId: nord, login: "o.bennani", isActive: true },
      { name: "SARA ALAMI", agencyId: nord, login: "s.alami", isActive: true },
      { name: "YANIS DRISSI", agencyId: null, login: null, isActive: false },
    ]);
    // The objectives of that month are still followed where the file places them.
    expect(await objectivesOf(SEPTEMBER)).toEqual(expect.arrayContaining(["SARA ALAMI · PSP @ SUD = 45", "YANIS DRISSI · PSP @ NORD = 15"]));
    expect(await objectivesOf(OCTOBER)).toEqual(BASE_OBJECTIVES);

    // The same file for a month after the latest objectives does update them.
    const next = await upload(file, NOVEMBER);
    expect(next.preview.warnings).toHaveLength(1);
    expect(await users()).toEqual([
      { name: "LINA CHRAIBI", agencyId: sud, login: "l.chraibi", isActive: true },
      { name: "NORA FILALI", agencyId: nord, login: "n.filali", isActive: true },
      { name: "OMAR BENNANI", agencyId: nord, login: "o.bennani", isActive: true },
      { name: "SARA ALAMI", agencyId: nord, login: "s.alami", isActive: true },
      { name: "YANIS DRISSI", agencyId: nord, login: "y.drissi", isActive: true },
    ]);
  });

  it("keeps the first of two columns that name the same objective", async () => {
    const outcome = await upload(
      workbook([["NORD", "N1", "SARA ALAMI", null, 50, 99, 5]], ["PDV", "Code POS", "Nom & Prénom", "LOGIN", "PSP V", "PSP", "IDAR"]),
    );
    expect(outcome.preview.columns).toEqual(["PSP", "I-DAR"]);
    expect(outcome.preview.rows[0].values).toEqual([50, 5]);
    expect(outcome.preview.warnings).toEqual(["Les colonnes « PSP V » et « PSP » désignent le même objectif ; la première est retenue."]);
    expect(await objectivesOf(OCTOBER)).toEqual(["SARA ALAMI · I-DAR @ NORD = 5", "SARA ALAMI · PSP @ NORD = 50"]);
  });

  it("returns the table of a month in indicator order, with its totals", async () => {
    const outcome = await upload(
      workbook(
        [
          ["SUD", "S1", "OMAR BENNANI", null, 1, 40, 3, null],
          ["NORD", "N1", "SARA ALAMI", null, 2, 50, null, 5],
          ["NORD", "N1", "LINA CHRAIBI", null, null, 30, 1.5, 4],
        ],
        ["PDV", "Code POS", "Nom & Prénom", "LOGIN", "FTTH", "PSP V", "Bonus", "IDAR"],
      ),
      OCTOBER,
      "octobre.xlsx",
    );

    const table = await getObjectivesTable(db, "2026-10-17");
    expect(table.month).toBe(OCTOBER);
    // The usual order of the objectives, then the columns the app does not know.
    expect(table.columns.map((c) => c.name)).toEqual(["PSP", "I-DAR", "FTTH", "Bonus"]);
    expect(table.rows.map((r) => [r.agency, r.seller, r.values])).toEqual([
      ["NORD", "LINA CHRAIBI", [30, 4, null, 1.5]],
      ["NORD", "SARA ALAMI", [50, 5, 2, null]],
      ["SUD", "OMAR BENNANI", [40, null, 1, 3]],
    ]);
    expect(table.totals).toEqual([120, 9, 3, 4.5]);
    expect(table.upload).toEqual({ id: outcome.importId, fileName: "octobre.xlsx", importedAt: expect.any(Date) });
  });

  it("shows only the objectives the month carries", async () => {
    await upload(BASE, SEPTEMBER);
    await upload(workbook([["NORD", "N1", "SARA ALAMI", 3, 55]], ["PDV", "Code POS", "Nom & Prénom", "Bonus", "PSP V"]), OCTOBER);

    const october = await getObjectivesTable(db, OCTOBER);
    expect(october.columns.map((c) => c.name)).toEqual(["PSP", "Bonus"]);
    expect(october.rows.map((r) => [r.seller, r.values])).toEqual([["SARA ALAMI", [55, 3]]]);
    expect(october.totals).toEqual([55, 3]);

    expect(await getObjectivesTable(db, "2026-08-01")).toEqual({ month: "2026-08-01", columns: [], rows: [], totals: [], upload: null });
  });

  it("shows the latest upload of the month as the source of its table", async () => {
    await upload(BASE, OCTOBER, "v1.xlsx");
    const second = await upload(REVISED, OCTOBER, "v2.xlsx");
    const table = await getObjectivesTable(db, OCTOBER);
    expect(table.upload).toMatchObject({ id: second.importId, fileName: "v2.xlsx" });
    expect(table.totals).toEqual([85, 2]);
  });

  it("gives back the workbook as it was sent", async () => {
    const { importId } = await upload(BASE, OCTOBER, "objectifs octobre.xlsx");
    const file = await getObjectivesFile(db, importId!);
    expect(file?.fileName).toBe("objectifs octobre.xlsx");
    expect(file?.content.equals(BASE)).toBe(true);
    expect(await getObjectivesFile(db, importId! + 1)).toBeNull();
  });
});

/** An import of the daily report, as the other history stores them. */
function dailyReport(): typeof imports.$inferInsert {
  return {
    dataset: "orders",
    fileName: "rapport.txt",
    fileHash: "daily-report",
    fileSize: 10,
    periodStart: OCTOBER,
    periodEnd: OCTOBER,
    capturedAt: new Date("2026-10-01T18:00:00Z"),
    rowCount: 0,
    rawContent: "",
  };
}
