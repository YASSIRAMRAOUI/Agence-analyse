import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { agencies, imports, offers, orders, plans, productTypes, sellers } from "@/db/schema";
import { ORDERS_DATASET } from "@/features/orders/report";
import { offerKey } from "@/features/tracking/classify";
import { NON_SALE_MIGRATIONS } from "@/features/tracking/rules";
import { getCoveredDaysIn, getFollowedAgencies, getProductTypes, getSales, type SalesData } from "./queries";

const OCTOBER = { from: "2026-10-01", to: "2026-10-31" };

describe("getSales", () => {
  let handle: DatabaseHandle;
  let db: Db;
  let data: SalesData;
  const id = { nord: 0, sud: 0, est: 0, psp: 0, ftth: 0, adsl: 0, p49: 0, sara: 0, omar: 0, lina: 0, karim: 0 };

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;

    // EST is known from the reports but not followed.
    const [sud, nord, est] = await db
      .insert(agencies)
      .values([
        { label: "SUD", name: "SUD", code: "S1" },
        { label: "NORD", name: "NORD", code: "N1" },
        { label: "EST", name: "EST", code: "E1", isActive: false },
      ])
      .returning({ id: agencies.id });
    Object.assign(id, { nord: nord.id, sud: sud.id, est: est.id });

    const [ftth, adsl, psp] = await db
      .insert(productTypes)
      .values([
        { name: "FTTH", sortOrder: 20 },
        { name: "ADSL", sortOrder: 20 },
        { name: "PSP", sortOrder: 10 },
      ])
      .returning({ id: productTypes.id });
    Object.assign(id, { psp: psp.id, ftth: ftth.id, adsl: adsl.id });
    const [p99, p49] = await db
      .insert(plans)
      .values([
        { productTypeId: psp.id, name: "99", sortOrder: 20 },
        { productTypeId: psp.id, name: "49", sortOrder: 10 },
      ])
      .returning({ id: plans.id });
    id.p49 = p49.id;
    await db.insert(offers).values([
      { key: offerKey("Forfait 49"), designation: "Forfait 49", productTypeId: psp.id, planId: p49.id },
      { key: offerKey("Forfait 99"), designation: "Forfait 99", productTypeId: psp.id, planId: p99.id },
      { key: offerKey("Fibre 100"), designation: "Fibre 100", productTypeId: ftth.id },
    ]);

    const [sara, omar, lina, karim] = await db
      .insert(sellers)
      .values([
        { name: "SARA ALAMI", login: "sara.alami", agencyId: nord.id },
        // A user of NORD who sold nothing.
        { name: "OMAR BENNANI", agencyId: nord.id },
        // A user of the agency that is not followed, who sold at NORD.
        { name: "LINA CHRAIBI", agencyId: est.id },
        // Removed since, without agency, but named by an order.
        { name: "KARIM TAZI", isActive: false },
        // Never listed: without agency, removed, or of the agency that is not followed, and without a sale.
        { name: "YANIS DRISSI" },
        { name: "NORA FASSI", agencyId: sud.id, isActive: false },
        { name: "ADAM FILALI", agencyId: est.id },
      ])
      .returning({ id: sellers.id });
    Object.assign(id, { sara: sara.id, omar: omar.id, lina: lina.id, karim: karim.id });

    const report = (dataset: string, periodStart: string, periodEnd: string) => ({
      dataset,
      fileHash: `${dataset}-${periodStart}-${periodEnd}`,
      fileSize: 1,
      periodStart,
      periodEnd,
      capturedAt: new Date("2026-10-07T08:00:00Z"),
      rowCount: 0,
      rawContent: "",
    });
    await db.insert(imports).values([
      report(ORDERS_DATASET, "2026-09-29", "2026-10-02"),
      report(ORDERS_DATASET, "2026-10-02", "2026-10-03"),
      report(ORDERS_DATASET, "2026-10-06", "2026-10-06"),
      report(ORDERS_DATASET, "2026-11-01", "2026-11-02"),
      // Another kind of upload covers no day of the daily report.
      report("objectives", "2026-10-08", "2026-10-08"),
    ]);

    let number = 0;
    const order = (values: Partial<typeof orders.$inferInsert>): typeof orders.$inferInsert => ({
      orderNumber: `O-${++number}`,
      startDate: "2026-10-01",
      agencyId: nord.id,
      sellerId: sara.id,
      offer: "Forfait 49",
      migrationType: "-",
      ...values,
    });
    await db.insert(orders).values([
      // Sales.
      order({}),
      order({ startDate: "2026-10-02", sellerId: lina.id, offer: "FIBRE  100", migrationType: null }),
      order({ startDate: "2026-10-03", agencyId: sud.id, sellerId: karim.id, migrationType: "Migration Prépayé Postpayé" }),
      order({ startDate: "2026-10-06", agencyId: sud.id, sellerId: null, offer: "forfait 99" }),
      // No longer in the latest report of its day.
      order({ removedAt: new Date("2026-10-04T08:00:00Z") }),
      // Migrations that are not sales, however the report writes them.
      order({ startDate: "2026-10-02", migrationType: NON_SALE_MIGRATIONS[0] }),
      order({ startDate: "2026-10-02", migrationType: "MIGRATION POSTPAYE PREPAYE" }),
      // Offers missing from the forfaits list, and an order without offer.
      order({ offer: "Offre mystère" }),
      order({ startDate: "2026-10-03", offer: "Offre mystère" }),
      order({ agencyId: sud.id, offer: "Autre offre" }),
      order({ agencyId: sud.id, offer: null }),
      // Outside the followed agencies or the period.
      order({ agencyId: est.id }),
      order({ agencyId: null }),
      order({ startDate: "2026-09-30" }),
      order({ startDate: "2026-11-01" }),
    ]);

    data = await getSales(db, OCTOBER);
  });

  afterAll(async () => {
    await handle?.close();
  });

  it("lists the followed agencies by name and the offers in catalogue order", async () => {
    expect(data.range).toEqual(OCTOBER);
    expect(data.agencies).toEqual([
      { id: id.nord, code: "N1", name: "NORD" },
      { id: id.sud, code: "S1", name: "SUD" },
    ]);
    expect(await getFollowedAgencies(db)).toEqual(data.agencies);
    expect(data.types.map((t) => t.name)).toEqual(["PSP", "ADSL", "FTTH"]);
    expect(await getProductTypes(db)).toEqual(data.types);
  });

  it("keeps the orders of a known forfait that count as a sale", () => {
    const byDay = [...data.sales].sort((a, b) => a.day.localeCompare(b.day));
    expect(byDay).toEqual([
      { day: "2026-10-01", agencyId: id.nord, sellerId: id.sara, typeId: id.psp, planId: id.p49, offerId: expect.any(Number) },
      // The offer is recognised whatever its case and spacing.
      { day: "2026-10-02", agencyId: id.nord, sellerId: id.lina, typeId: id.ftth, planId: null, offerId: expect.any(Number) },
      { day: "2026-10-03", agencyId: id.sud, sellerId: id.karim, typeId: id.psp, planId: id.p49, offerId: expect.any(Number) },
      { day: "2026-10-06", agencyId: id.sud, sellerId: null, typeId: id.psp, planId: expect.any(Number), offerId: expect.any(Number) },
    ]);
    // Each sale points to its line of the forfaits list.
    const designation = new Map(data.offers.map((o) => [o.id, o.designation]));
    expect(byDay.map((s) => designation.get(s.offerId))).toEqual(["Forfait 49", expect.any(String), "Forfait 49", "Forfait 99"]);
    expect(data.plans.map((p) => [p.typeId, p.name])).toEqual([
      [id.psp, "49"],
      [id.psp, "99"],
    ]);
  });

  it("reports what is not counted", () => {
    // The migrations that are not sales and the order without offer are simply left out.
    expect(data.unknownOffers).toEqual([
      { offer: "Offre mystère", orders: 2 },
      { offer: "Autre offre", orders: 1 },
    ]);
  });

  it("lists the users of the followed agencies and whoever sold there", () => {
    expect(data.sellers).toEqual([
      { id: id.karim, name: "KARIM TAZI", login: null, agencyId: null, isActive: false },
      { id: id.lina, name: "LINA CHRAIBI", login: null, agencyId: id.est, isActive: true },
      { id: id.omar, name: "OMAR BENNANI", login: null, agencyId: id.nord, isActive: true },
      { id: id.sara, name: "SARA ALAMI", login: "sara.alami", agencyId: id.nord, isActive: true },
    ]);
  });

  it("gives the days of the period covered by a daily report", async () => {
    expect(data.coveredDays).toEqual(["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-06"]);
    expect(await getCoveredDaysIn(db, { from: "2026-10-02", to: "2026-10-05" })).toEqual(["2026-10-02", "2026-10-03"]);
    expect(await getCoveredDaysIn(db, { from: "2026-10-07", to: "2026-10-31" })).toEqual([]);
  });

  it("restricts the sales to the period asked", async () => {
    const firstDays = await getSales(db, { from: "2026-10-01", to: "2026-10-02" });
    expect(firstDays.sales.map((s) => s.day).sort()).toEqual(["2026-10-01", "2026-10-02"]);
    expect([...firstDays.unknownOffers].sort((a, b) => a.offer.localeCompare(b.offer, "fr"))).toEqual([
      { offer: "Autre offre", orders: 1 },
      { offer: "Offre mystère", orders: 1 },
    ]);
    // KARIM sold on the 3rd only: outside the period, he is not listed.
    expect(firstDays.sellers.map((s) => s.name)).toEqual(["LINA CHRAIBI", "OMAR BENNANI", "SARA ALAMI"]);
    expect(firstDays.coveredDays).toEqual(["2026-10-01", "2026-10-02"]);
  });

  it("returns nothing to count when no agency is followed", async () => {
    await db.update(agencies).set({ isActive: false });
    const none = await getSales(db, OCTOBER);
    expect(none.agencies).toEqual([]);
    expect(none.sales).toEqual([]);
    expect(none.unknownOffers).toEqual([]);
    expect(none.sellers).toEqual([]);
    expect(none.coveredDays).toEqual(data.coveredDays);
  });
});
