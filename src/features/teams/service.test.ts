import { readFileSync } from "node:fs";
import path from "node:path";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeXlsx, type XlsxCell } from "../../../tests/helpers/xlsx";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { imports, sellers } from "@/db/schema";
import { applySeeds } from "@/db/seed";
import { runImport } from "@/features/imports/service";
import { parseOrdersReport } from "@/features/orders/report";
import { deleteTeamUpload, getTeamView, listTeamUploads, TEAM_DATASET, runTeamImport, teamsInForce } from "./service";

const FIXTURE = readFileSync(new URL("../../../tests/fixtures/commandes-distributeur-2026-09-20.txt", import.meta.url), "utf8");
const SEPTEMBER = "2026-09-01";
/** A person of the fixture report, who sold that day. */
const SELLER = parseOrdersReport(FIXTURE).records[0].createdBy!;

function team(lines: XlsxCell[][]): Buffer {
  return writeXlsx([{ sheet: "Equipe", rows: [["PDV", "DSM", "Nom & Prénom", "LOGIN", "PSP V", "FTTH"], ...lines] }]);
}

const FILE = team([
  ["PDV EST", "KARIM SUP", SELLER, null, 10, 1],
  ["PDV EST", "KARIM SUP", "NADIA INCONNUE", null, 5, null],
]);

describe("other supervisors' teams", () => {
  let handle: DatabaseHandle;
  let db: Db;

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
    await applySeeds(db, { usersFile: path.join(import.meta.dirname, "absent.json") });
    const content = FIXTURE;
    const outcome = await runImport(db, { content, fileName: "jour.txt", fileSize: content.length, capturedAt: new Date("2026-09-20T10:00:00Z") }, { dryRun: false });
    expect(outcome.ok).toBe(true);
  });
  afterAll(async () => {
    await handle?.close();
  });

  const teamImports = async () => (await db.select({ n: count() }).from(imports).where(eq(imports.dataset, TEAM_DATASET)))[0].n;

  it("previews a team file without keeping it, and names who the report does not know", async () => {
    const outcome = await runTeamImport(db, { file: FILE, fileName: "equipe.xlsx", month: SEPTEMBER }, { dryRun: true });
    expect(outcome.ok && !outcome.committed).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.rows.map((r) => r.seller)).toEqual([SELLER, "NADIA INCONNUE"]);
    expect(outcome.preview.warnings.join(" ")).toContain("NADIA INCONNUE");
    expect(await teamImports()).toBe(0);
  });

  it("shows what the team sold, under the file's PDV, against its objectives", async () => {
    const usersBefore = (await db.select({ n: count() }).from(sellers))[0].n;
    const outcome = await runTeamImport(db, { file: FILE, fileName: "equipe.xlsx", month: SEPTEMBER }, { dryRun: false });
    expect(outcome.ok && outcome.committed).toBe(true);
    // Nobody of the file becomes a user of the app.
    expect((await db.select({ n: count() }).from(sellers))[0].n).toBe(usersBefore);

    const [upload] = await listTeamUploads(db);
    expect(upload).toMatchObject({ supervisor: "KARIM SUP", month: SEPTEMBER, fileName: "equipe.xlsx" });
    const view = await getTeamView(db, upload.id);
    expect(view).not.toBeNull();
    if (!view) return;
    expect(view.sales.agencies).toEqual([{ id: -1, code: null, name: "PDV EST" }]);
    expect(view.missing).toEqual(["NADIA INCONNUE"]);
    expect(view.sales.sales.length).toBeGreaterThan(0);
    expect(view.sales.sales.every((s) => s.agencyId === -1)).toBe(true);
    expect(new Set(view.sales.sales.map((s) => s.sellerId)).size).toBe(1);
    expect(view.report.agencies.map((a) => a.name)).toEqual(["PDV EST"]);
  });

  it("keeps one file per supervisor and month: the same file again is a duplicate, a new one replaces it", async () => {
    const again = await runTeamImport(db, { file: FILE, fileName: "equipe.xlsx", month: SEPTEMBER }, { dryRun: false });
    expect(again.ok && again.preview.duplicateOf).toBeTruthy();

    const revised = team([["PDV EST", "KARIM SUP", SELLER, null, 12, 2]]);
    const outcome = await runTeamImport(db, { file: revised, fileName: "equipe-v2.xlsx", month: SEPTEMBER }, { dryRun: false });
    expect(outcome.ok && outcome.preview.replaces?.fileName).toBe("equipe.xlsx");
    const inForce = teamsInForce(await listTeamUploads(db));
    expect(inForce.map((t) => t.fileName)).toEqual(["equipe-v2.xlsx"]);

    await deleteTeamUpload(db, inForce[0].id);
    expect(teamsInForce(await listTeamUploads(db)).map((t) => t.fileName)).toEqual(["equipe.xlsx"]);
  });
});
