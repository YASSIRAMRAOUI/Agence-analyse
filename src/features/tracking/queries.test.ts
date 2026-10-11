import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { writeXlsx } from "../../../tests/helpers/xlsx";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { agencies, imports, orders, sellers } from "@/db/schema";
import { saveAgency } from "@/features/agencies/service";
import { addForfaits } from "@/features/forfaits/service";
import { runObjectivesImport } from "@/features/objectives/service";
import { ORDERS_DATASET } from "@/features/orders/report";
import type { MeasureSet, TrackingReport } from "./compute";
import { getTrackingMonths, getTrackingReport } from "./queries";

const SEPTEMBER = "2026-09-01";
const OCTOBER = "2026-10-01";
const NOVEMBER = "2026-11-01";

/**
 * A small month: two followed agencies (NORD, SUD) and one that is not
 * (OUEST), reports from 30 September to 3 October, objectives for October and
 * November. The sales are listed in `beforeAll`, next to what each one counts for.
 */
describe("monthly follow-up, from the database", () => {
  let handle: DatabaseHandle;
  let db: Db;
  let yanis: number;

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;

    const nord = await saveAgency(db, null, { code: "N1", name: "NORD" });
    const sud = await saveAgency(db, null, { code: "S1", name: "SUD" });
    const [{ id: ouest }] = await db
      .insert(agencies)
      .values({ code: "O1", label: "OUEST", name: "OUEST", isActive: false })
      .returning({ id: agencies.id });

    await addForfaits(db, [
      { designation: "Forfait 49", type: "PSP", plan: "49" },
      { designation: "Forfait 99", type: "PSP", plan: "99" },
      { designation: "Idar Duo", type: "IDAR", plan: null },
      { designation: "Fibre 100", type: "FTTH", plan: "100 Mega" },
    ]);

    const objectivesFile = writeXlsx([
      {
        sheet: "Objectifs",
        rows: [
          ["PDV", "Code POS", "Nom & Prénom", "LOGIN", "PSP V", "Objectif FLEXI", "Objectif Hors FLEXI", "I-DAR", "FTTH", "Bonus"],
          ["NORD", "N1", "SARA ALAMI", "s.alami", 20, 12, 8, 4, 2, 1],
          ["SUD", "S1", "OMAR BENNANI", "o.bennani", 10, 6, 4, null, 3, null],
          ["OUEST", "O1", "LINA CHRAIBI", "l.chraibi", 30, 20, 10, 5, 5, 1],
        ],
      },
    ]);
    for (const month of [OCTOBER, NOVEMBER]) {
      const outcome = await runObjectivesImport(db, { file: objectivesFile, fileName: "objectifs.xlsx", month }, { dryRun: false });
      if (!outcome.ok || !outcome.committed) throw new Error("The objectives of the fixture were not saved.");
    }

    const userIds = new Map((await db.select({ id: sellers.id, name: sellers.name }).from(sellers)).map((s) => [s.name, s.id]));
    const sara = userIds.get("SARA ALAMI")!;
    const omar = userIds.get("OMAR BENNANI")!;
    // A user of the agency that is not followed, and one attached to no agency.
    const [{ id: lina }, { id: unattached }] = await db
      .insert(sellers)
      .values([{ name: "LINA CHRAIBI", agencyId: ouest }, { name: "YANIS DRISSI" }])
      .returning({ id: sellers.id });
    yanis = unattached;

    // One report over the change of month, then one per day.
    const reports = [
      ["2026-09-30", "2026-10-01"],
      ["2026-10-02", "2026-10-02"],
      ["2026-10-03", "2026-10-03"],
    ];
    await db.insert(imports).values(
      reports.map(([periodStart, periodEnd]) => ({
        dataset: ORDERS_DATASET,
        fileName: `rapport-${periodEnd}.txt`,
        fileHash: `report-${periodEnd}`,
        fileSize: 1,
        periodStart,
        periodEnd,
        capturedAt: new Date(`${periodEnd}T18:00:00Z`),
        rowCount: 0,
        rawContent: "",
      })),
    );

    let orderNumber = 31000000;
    const rows: (typeof orders.$inferInsert)[] = [];
    const add = (n: number, startDate: string, agencyId: number, sellerId: number, offer: string, extra: Partial<typeof orders.$inferInsert> = {}) => {
      for (let i = 0; i < n; i++) {
        rows.push({ orderNumber: String(orderNumber++), startDate, agencyId, sellerId, offer, orderType: "Acquisition", migrationType: "-", ...extra });
      }
    };
    // 30 September: another month.
    add(4, "2026-09-30", nord, sara, "Forfait 49");
    // 1 October.
    add(3, "2026-10-01", nord, sara, "Forfait 49"); // PSP + FLEXI
    add(2, "2026-10-01", sud, omar, "FORFAIT  49"); // PSP + FLEXI, whatever the case and spacing of the offer
    add(5, "2026-10-01", ouest, lina, "Forfait 49"); // neither a followed agency nor one of its users
    // 2 October.
    add(1, "2026-10-02", nord, sara, "Forfait 99"); // PSP + Hors FLEXI
    add(1, "2026-10-02", nord, sara, "Forfait 99", { orderType: "Migration", migrationType: "Migration Postpayé Postpayé" }); // not a sale
    add(1, "2026-10-02", nord, sara, "Forfait 99", { orderType: "Migration", migrationType: "Migration Prépayé Postpayé" }); // PSP + Hors FLEXI
    add(2, "2026-10-02", nord, sara, "Idar Duo"); // I-DAR (HOME)
    add(1, "2026-10-02", ouest, sara, "Forfait 49"); // PSP + FLEXI for the user, for no followed agency
    add(1, "2026-10-02", nord, yanis, "Forfait 49"); // PSP + FLEXI for the agency
    add(1, "2026-10-02", nord, sara, "Offre mystère"); // not in the Forfaits tab
    add(1, "2026-10-02", nord, sara, "Forfait 49", { removedAt: new Date("2026-10-02T20:00:00Z") }); // gone from a later report
    // 3 October.
    add(1, "2026-10-03", sud, omar, "Fibre 100"); // FTTH (HOME)
    add(1, "2026-10-03", sud, omar, "Forfait 99"); // PSP + Hors FLEXI
    // After the last report.
    add(1, "2026-10-05", nord, sara, "Forfait 49");
    await db.insert(orders).values(rows);
  });
  afterAll(async () => {
    await handle?.close();
  });

  /** Sales by objective name. */
  const realised = (report: TrackingReport, set: MeasureSet) =>
    Object.fromEntries(report.indicators.map((i) => [i.name, set.byIndicator[i.id].realised]));
  const objective = (report: TrackingReport, set: MeasureSet) =>
    Object.fromEntries(report.indicators.map((i) => [i.name, set.byIndicator[i.id].objective]));
  const agency = (report: TrackingReport, name: string) => report.agencies.find((a) => a.name === name)!;

  it("lists the months that have a report or objectives", async () => {
    expect(await getTrackingMonths(db)).toEqual([NOVEMBER, OCTOBER, SEPTEMBER]);
  });

  it("follows the objectives of the uploaded file, under their usual names", async () => {
    const { report } = await getTrackingReport(db, { month: OCTOBER });
    expect(report.indicators.map((i) => [i.name, i.tracked, i.inHome])).toEqual([
      ["PSP", true, false],
      ["FLEXI", true, false],
      ["Hors FLEXI", true, false],
      ["I-DAR", true, true],
      ["FTTH", true, true],
      // No offer of that name: the column only carries objectives.
      ["Bonus", false, false],
    ]);
    expect(report.hasHome).toBe(true);
    expect(objective(report, agency(report, "NORD"))).toEqual({ PSP: 20, FLEXI: 12, "Hors FLEXI": 8, "I-DAR": 4, FTTH: 2, Bonus: 1 });
    expect(objective(report, agency(report, "SUD"))).toEqual({ PSP: 10, FLEXI: 6, "Hors FLEXI": 4, "I-DAR": null, FTTH: 3, Bonus: null });
    expect(objective(report, report.total)).toEqual({ PSP: 30, FLEXI: 18, "Hors FLEXI": 12, "I-DAR": 4, FTTH: 5, Bonus: 1 });
  });

  it("counts the sales of the month up to the last covered day", async () => {
    const { report, lastCoveredDay } = await getTrackingReport(db, { month: "2026-10-15" });
    expect(lastCoveredDay).toBe("2026-10-03");
    // October 2026 has 27 working days (Sundays off); three of them are worked on the 3rd.
    expect(report.progress).toMatchObject({ start: OCTOBER, end: "2026-10-31", asOf: "2026-10-03", total: 27, worked: 3, remaining: 24 });

    // The agency that is not followed is absent.
    expect(report.agencies.map((a) => a.name)).toEqual(["NORD", "SUD"]);
    expect(realised(report, agency(report, "NORD"))).toEqual({ PSP: 6, FLEXI: 4, "Hors FLEXI": 2, "I-DAR": 2, FTTH: 0, Bonus: 0 });
    expect(realised(report, agency(report, "SUD"))).toEqual({ PSP: 3, FLEXI: 2, "Hors FLEXI": 1, "I-DAR": 0, FTTH: 1, Bonus: 0 });
    expect(realised(report, report.total)).toEqual({ PSP: 9, FLEXI: 6, "Hors FLEXI": 3, "I-DAR": 2, FTTH: 1, Bonus: 0 });
    expect(report.total.home).toMatchObject({ objective: 9, realised: 3 });

    const nordPsp = agency(report, "NORD").byIndicator[report.indicators[0].id];
    expect(nordPsp.rate).toBeCloseTo(6 / 20);
    expect(nordPsp.landing).toBeCloseTo((6 * 27) / 3);
    expect(nordPsp.dailyRequired).toBeCloseTo((20 - 6) / 24);
  });

  it("counts a user's sales wherever they were made, and an agency's sales whoever made them", async () => {
    const { report } = await getTrackingReport(db, { month: OCTOBER });
    const nord = agency(report, "NORD");
    expect(nord.sellers.map((s) => [s.name, s.kind])).toEqual([
      ["SARA ALAMI", "member"],
      ["YANIS DRISSI", "unassigned"],
    ]);
    const [sara, unattached] = nord.sellers;
    // One more PSP than her agency: the sale made at the agency that is not followed.
    expect(realised(report, sara)).toEqual({ PSP: 6, FLEXI: 4, "Hors FLEXI": 2, "I-DAR": 2, FTTH: 0, Bonus: 0 });
    expect(objective(report, sara)).toEqual({ PSP: 20, FLEXI: 12, "Hors FLEXI": 8, "I-DAR": 4, FTTH: 2, Bonus: 1 });
    expect(Object.values(sara.elsewhere)).toEqual([1, 1]);
    expect(realised(report, unattached)).toEqual({ PSP: 1, FLEXI: 1, "Hors FLEXI": 0, "I-DAR": 0, FTTH: 0, Bonus: 0 });

    const [omar] = agency(report, "SUD").sellers;
    expect(omar.name).toBe("OMAR BENNANI");
    expect(realised(report, omar)).toEqual({ PSP: 3, FLEXI: 2, "Hors FLEXI": 1, "I-DAR": 0, FTTH: 1, Bonus: 0 });
    // Nobody of the agency that is not followed appears, even with objectives in the file.
    expect(report.agencies.flatMap((a) => a.sellers.map((s) => s.name))).not.toContain("LINA CHRAIBI");
  });

  it("leaves out the migrations that are not sales, the removed orders and the unknown offers", async () => {
    const { report } = await getTrackingReport(db, { month: OCTOBER });
    // 14 orders at NORD and SUD; the non-sale migration and the unknown offer count for nothing.
    expect(report.orders).toEqual({ total: 14, counted: 12, unclassified: 1 });
    expect(report.issues.unclassifiedOffers).toEqual([{ offer: "Offre mystère", orders: 1 }]);
    expect(report.issues.unassignedSellers).toEqual([{ sellerId: yanis, name: "YANIS DRISSI", orders: 1 }]);
    expect(report.issues.uncoveredDays).toEqual([]);
    expect(report.daily.map((d) => [d.day, d.counts[report.indicators[0].id], d.home])).toEqual([
      ["2026-10-01", 5, 0],
      ["2026-10-02", 3, 2],
      ["2026-10-03", 1, 1],
    ]);
  });

  it("shows the objectives of a month without any report, with no sale", async () => {
    const { report, lastCoveredDay } = await getTrackingReport(db, { month: NOVEMBER });
    expect(lastCoveredDay).toBeNull();
    expect(report.progress).toMatchObject({ asOf: null, worked: 0 });
    expect(objective(report, report.total)).toEqual({ PSP: 30, FLEXI: 18, "Hors FLEXI": 12, "I-DAR": 4, FTTH: 5, Bonus: 1 });
    expect(realised(report, report.total)).toEqual({ PSP: 0, FLEXI: 0, "Hors FLEXI": 0, "I-DAR": 0, FTTH: 0, Bonus: 0 });
    expect(report.daily).toEqual([]);
    expect(report.orders).toEqual({ total: 0, counted: 0, unclassified: 0 });
  });

  it("counts the sales of a month without objectives", async () => {
    const { report, lastCoveredDay } = await getTrackingReport(db, { month: SEPTEMBER });
    expect(lastCoveredDay).toBe("2026-09-30");
    expect(realised(report, agency(report, "NORD"))).toMatchObject({ PSP: 4, FLEXI: 4 });
    expect(objective(report, report.total)).toEqual({ PSP: null, FLEXI: null, "Hors FLEXI": null, "I-DAR": null, FTTH: null, Bonus: null });
  });

  it("keeps the fixture as described", async () => {
    // Guards the hand counts above: 26 orders, one of them removed, and four users.
    expect(await db.$count(orders)).toBe(26);
    expect((await db.select({ name: sellers.name }).from(sellers).orderBy(asc(sellers.name))).map((s) => s.name)).toEqual([
      "LINA CHRAIBI",
      "OMAR BENNANI",
      "SARA ALAMI",
      "YANIS DRISSI",
    ]);
    expect(await db.$count(agencies, eq(agencies.isActive, true))).toBe(2);
  });
});
