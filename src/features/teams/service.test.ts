import { readFileSync } from "node:fs";
import path from "node:path";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeXlsx, type XlsxCell } from "../../../tests/helpers/xlsx";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { imports, sellers, type TeamImportMeta } from "@/db/schema";
import { applySeeds } from "@/db/seed";
import { runImport } from "@/features/imports/service";
import { parseOrdersReport } from "@/features/orders/report";
import { deleteTeamUpload, getTeamView, listTeams, TEAM_DATASET, runTeamImport, teamsInForce } from "./service";

const FIXTURE = readFileSync(new URL("../../../tests/fixtures/commandes-distributeur-2026-09-20.txt", import.meta.url), "utf8");
const SEPTEMBER = "2026-09-01";
const OCTOBER = "2026-10-01";
const RECORDS = parseOrdersReport(FIXTURE).records;
/** People of the fixture report, who sold that day. */
const SELLER = RECORDS[0].createdBy!;
const OTHER = RECORDS.map((r) => r.createdBy!).find((name) => name !== SELLER)!;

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

    const [team] = await listTeams(db);
    expect(team).toMatchObject({ supervisor: "KARIM SUP", month: SEPTEMBER, fileName: "equipe.xlsx", people: 2, inFile: 1, mine: false });
    expect(team.key).toBe(`${team.uploadId}-0`);
    const view = await getTeamView(db, team.key);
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
    const inForce = teamsInForce(await listTeams(db));
    expect(inForce.map((t) => t.fileName)).toEqual(["equipe-v2.xlsx"]);

    await deleteTeamUpload(db, inForce[0].uploadId);
    expect(teamsInForce(await listTeams(db)).map((t) => t.fileName)).toEqual(["equipe.xlsx"]);
  });

  /** A file with two supervisors: KARIM SUP's team and LEILA SUP's, whose only person is a user of the app. */
  const TWO_TEAMS = team([
    ["PDV EST", "KARIM SUP", SELLER, null, 10, 1],
    ["PDV OUEST", "LEILA SUP", OTHER, null, 8, 2],
    ["PDV EST", "karim  sup", "NADIA INCONNUE", null, 5, null],
  ]);

  it("makes one team per supervisor of a file, and recognises the user's own", async () => {
    await db.update(sellers).set({ isUser: true }).where(eq(sellers.name, OTHER));
    const outcome = await runTeamImport(db, { file: TWO_TEAMS, fileName: "equipes.xlsx", month: OCTOBER }, { dryRun: false });
    expect(outcome.ok && outcome.committed).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.preview.warnings.join(" ")).toContain("2 équipes dans ce fichier : KARIM SUP (2), LEILA SUP (1)");

    const october = (await listTeams(db)).filter((t) => t.month === OCTOBER);
    expect(october.map((t) => [t.supervisor, t.people, t.inFile, t.mine])).toEqual([
      ["KARIM SUP", 2, 2, false],
      ["LEILA SUP", 1, 2, true],
    ]);
    const karim = await getTeamView(db, october[0].key);
    expect(karim?.sales.agencies.map((a) => a.name)).toEqual(["PDV EST"]);
    expect(karim?.missing).toEqual(["NADIA INCONNUE"]);
    expect((await getTeamView(db, october[1].key))?.supervisor).toBe("LEILA SUP");
    expect(await getTeamView(db, `${october[0].uploadId}-9`)).toBeNull();
    expect(await getTeamView(db, "nothing")).toBeNull();
  });

  it("reads again a file uploaded before its lines kept their supervisor", async () => {
    const old: TeamImportMeta = {
      kind: "team",
      supervisor: "KARIM SUP",
      columns: ["PSP V", "FTTH"],
      rows: [
        { agency: "PDV EST", seller: SELLER, login: null, values: [10, 1] },
        { agency: "PDV OUEST", seller: OTHER, login: null, values: [8, 2] },
        { agency: "PDV EST", seller: "NADIA INCONNUE", login: null, values: [5, null] },
      ],
    };
    const [{ id }] = await db
      .insert(imports)
      .values({
        dataset: TEAM_DATASET,
        fileName: "ancien.xlsx",
        fileHash: "old-format",
        fileSize: TWO_TEAMS.length,
        periodStart: "2026-11-01",
        periodEnd: "2026-11-30",
        capturedAt: new Date(),
        rowCount: 3,
        warnings: [],
        meta: old,
        rawContent: TWO_TEAMS.toString("base64"),
      })
      .returning({ id: imports.id });
    const teams = (await listTeams(db)).filter((t) => t.uploadId === id);
    expect(teams.map((t) => t.supervisor)).toEqual(["KARIM SUP", "LEILA SUP"]);
  });
});
