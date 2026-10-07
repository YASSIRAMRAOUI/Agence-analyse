import { readFileSync } from "node:fs";
import { asc, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderReport, type RenderCell } from "../../../tests/helpers/firefox-text";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { agencies, customers, imports, orderSnapshots, orders, sellers } from "@/db/schema";
import { parseOrdersReport } from "@/features/orders/report";
import { deleteImport, runImport, type ImportRequest } from "./service";

const FIXTURE = readFileSync(new URL("../../../tests/fixtures/commandes-distributeur-2026-09-20.txt", import.meta.url), "utf8");
const { report } = parseOrdersReport(FIXTURE);
const DAY = "2026-09-20";

function request(content: string, capturedAt: string, fileName = "export.txt"): ImportRequest {
  return { content, fileName, fileSize: content.length, capturedAt: new Date(capturedAt) };
}

/** Re-renders the fixture's rows as a new export of the same day. */
function exportOf(rows: RenderCell[][], footerAmount: string): string {
  return renderReport({
    title: "Commandes Distributeur Aujourd'hui",
    columns: report.columns,
    rows,
    footerTotals: { 5: "0", 15: footerAmount },
  });
}

const tableCount = async (db: Db, table: typeof orders | typeof agencies | typeof imports) =>
  (await db.select({ n: count() }).from(table))[0].n;

describe("import pipeline", () => {
  let handle: DatabaseHandle;
  let db: Db;
  const ids: Record<string, number> = {};

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
  });
  afterAll(async () => {
    await handle?.close();
  });

  it("previews without writing anything", async () => {
    const outcome = await runImport(db, request(FIXTURE, "2026-09-20T10:00:00Z"), { dryRun: true });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.committed).toBe(false);
    expect(outcome.preview.stats).toEqual({ inserted: 7, updated: 0, unchanged: 0, removed: 0, restored: 0 });
    expect(outcome.preview.period).toEqual({ start: DAY, end: DAY, label: "Aujourd'hui" });
    expect(outcome.preview.checks.every((c) => c.ok)).toBe(true);
    expect(await tableCount(db, orders)).toBe(0);
    expect(await tableCount(db, imports)).toBe(0);
    expect(await tableCount(db, agencies)).toBe(0);
  });

  it("imports the daily export", async () => {
    const outcome = await runImport(db, request(FIXTURE, "2026-09-20T10:00:00Z", "matin.txt"), { dryRun: false });
    expect(outcome.ok && outcome.committed).toBe(true);
    if (!outcome.ok) return;
    ids.morning = outcome.importId!;
    expect(outcome.preview.stats).toEqual({ inserted: 7, updated: 0, unchanged: 0, removed: 0, restored: 0 });

    expect(await tableCount(db, orders)).toBe(7);
    const agencyRows = await db.select().from(agencies).orderBy(asc(agencies.code));
    expect(agencyRows.map((a) => [a.code, a.name])).toEqual([
      ["CPD06B0202", "PDV IWACO B0202"],
      ["CPD06B0303", "PDV iwaco CPD06B0303"],
      ["CPD06B1505", "Corner Shop Iwaco CPD06B1505"],
      ["CPD06G0404", "BENSAID, KHALID"],
      ["CPD06I1101", "IWACO IVORY"],
      ["CPD06S0606", "PDV Iwaco S0606"],
    ]);
    expect((await db.select().from(sellers)).map((s) => s.name).sort()).toEqual([
      "ANOUAR ZEROUAL", "HAJAR LOUDIY", "ISMAIL DAOUD", "SALMA El-hadi", "SANAA BELKHAYATI", "YOUSSEF HAMDAN",
    ]);
    expect((await db.select({ n: count() }).from(customers))[0].n).toBe(7);

    const [order] = await db.select().from(orders).where(eq(orders.orderNumber, "31000007"));
    const [agency] = await db.select().from(agencies).where(eq(agencies.code, "CPD06B0303"));
    expect(order).toMatchObject({ agencyId: agency.id, amountCents: 4900, startDate: DAY, removedAt: null });
  });

  it("detects a file that was already imported", async () => {
    const outcome = await runImport(db, request(FIXTURE.replace(/\n/g, "\r\n"), "2026-09-21T08:00:00Z"), {
      dryRun: false,
    });
    expect(outcome.ok && !outcome.committed && outcome.preview.duplicateOf?.id).toBe(ids.morning);
    expect(await tableCount(db, imports)).toBe(1);
  });

  it("applies a later export of the same day: status change, cancellation, new order", async () => {
    const rows: RenderCell[][] = report.rows.map((r) => r.map((c) => ({ ...c })));
    rows[3][11] = { text: "Activée" }; // 31000004 activated
    rows.splice(4, 1); // 31000005 cancelled
    rows.push(report.rows[0].map((c, i) => (i === 0 ? { text: "31000008", url: c.url?.replace("01AAA", "08AAA") } : c)));
    const evening = exportOf(rows, "MAD 743,00");

    const outcome = await runImport(db, request(evening, "2026-09-20T18:00:00Z", "soir.txt"), { dryRun: false });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    ids.evening = outcome.importId!;
    expect(outcome.preview.stats).toEqual({ inserted: 1, updated: 1, unchanged: 5, removed: 1, restored: 0 });

    const byNumber = Object.fromEntries((await db.select().from(orders)).map((o) => [o.orderNumber, o]));
    expect(Object.keys(byNumber)).toHaveLength(8);
    expect(byNumber["31000004"].status).toBe("Activée");
    expect(byNumber["31000005"].removedByImportId).toBe(ids.evening);
    expect(byNumber["31000005"].removedAt).not.toBeNull();
    expect(byNumber["31000008"].firstImportId).toBe(ids.evening);
  });

  it("does not let an older capture override a newer one", async () => {
    const noon = exportOf(report.rows, "MAD 743,00");
    const outcome = await runImport(db, request(noon, "2026-09-20T12:00:00Z", "midi.txt"), { dryRun: false });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    ids.noon = outcome.importId!;
    expect(outcome.preview.stats).toEqual({ inserted: 0, updated: 0, unchanged: 8, removed: 0, restored: 0 });
    const [cancelled] = await db.select().from(orders).where(eq(orders.orderNumber, "31000005"));
    expect(cancelled.removedByImportId).toBe(ids.evening);
  });

  it("rolls back the effect of a deleted import", async () => {
    const stats = await deleteImport(db, ids.evening);
    expect(stats).toEqual({ inserted: 0, updated: 1, unchanged: 5, removed: 0, restored: 1, deleted: 1 });

    const byNumber = Object.fromEntries((await db.select().from(orders)).map((o) => [o.orderNumber, o]));
    expect(Object.keys(byNumber).sort()).toEqual([
      "31000001", "31000002", "31000003", "31000004", "31000005", "31000006", "31000007",
    ]);
    expect(byNumber["31000004"].status).toBe("Activation");
    expect(byNumber["31000005"].removedAt).toBeNull();
    expect(byNumber["31000001"].lastImportId).toBe(ids.noon);
    expect((await db.select({ n: count() }).from(orderSnapshots))[0].n).toBe(14);

    await deleteImport(db, ids.noon);
    await deleteImport(db, ids.morning);
    expect(await tableCount(db, orders)).toBe(0);
    expect(await tableCount(db, agencies)).toBe(6);
  });

  it("explains why a file cannot be imported", async () => {
    const other = renderReport({ title: "Autre", columns: ["Nom", "Ville"], rows: [["Ali", "Rabat"]] });
    const outcome = await runImport(db, request(other, "2026-09-20T10:00:00Z"), { dryRun: true });
    expect(outcome).toMatchObject({ ok: false, error: expect.stringContaining("Commandes Distributeur") });

    const garbage = await runImport(db, request("pas un rapport", "2026-09-20T10:00:00Z"), { dryRun: true });
    expect(garbage).toMatchObject({ ok: false, error: expect.stringContaining("Aucun tableau") });
  });

  it("asks for the date when an empty export does not state it", async () => {
    const empty = renderReport({
      title: "Commandes",
      columns: report.columns,
      rows: [],
      periodLabel: "Personnalisé",
    });
    const outcome = await runImport(db, request(empty, "2026-09-22T10:00:00Z"), { dryRun: true });
    expect(outcome).toMatchObject({ ok: false, needsPeriod: true });

    const withDate = await runImport(
      db,
      { ...request(empty, "2026-09-22T10:00:00Z"), periodOverride: { start: "2026-09-22", end: "2026-09-22" } },
      { dryRun: false },
    );
    expect(withDate.ok && withDate.committed).toBe(true);
    if (withDate.ok) expect(withDate.preview.rowCount).toBe(0);
  });
});
