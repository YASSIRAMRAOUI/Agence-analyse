import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderReport, type RenderCell } from "../../../tests/helpers/firefox-text";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { getAgencyPeriodStats, getAgency, getAgencySellers } from "@/features/agencies/queries";
import { runImport } from "@/features/imports/service";
import { listImports } from "@/features/imports/queries";
import { getSellerPeriodStats } from "@/features/sellers/queries";
import { getBreakdown, getCoveredDays, getDashboard, getDailySeries, getOrderFilterOptions, listOrders } from "./queries";
import { parseOrdersReport } from "./report";

const FIXTURE = readFileSync(new URL("../../../tests/fixtures/commandes-distributeur-2026-09-20.txt", import.meta.url), "utf8");
const { report } = parseOrdersReport(FIXTURE);
const BASE = "https://inwi-b2c.my.site.com/SuperviseurCommercial/s/detail/";

/** The day before: three orders, one of them from an agency absent on the 20th. */
function previousDayExport(): string {
  const rows: RenderCell[][] = report.rows.slice(0, 3).map((r, i) =>
    r.map((c, col) => {
      if (col === 0) return { text: `3000000${i + 1}`, url: `${BASE}80100000000000${i + 1}BBB` };
      if (col === 12) return { text: "19/09/2026" };
      return c;
    }),
  );
  rows[2][6] = { text: "Agences CPD06B9999 PDV TEST", url: `${BASE}001000000000A99AAA` };
  return renderReport({
    title: "Commandes Distributeur Aujourd'hui",
    columns: report.columns,
    rows,
    footerTotals: { 5: "0", 15: "MAD 147,00" },
    periodLabel: "Aujourd'hui(19 sept. 2026 - 19 sept. 2026)",
  });
}

describe("analytics queries", () => {
  let handle: DatabaseHandle;
  let db: Db;

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
    const day19 = previousDayExport();
    for (const [content, capturedAt] of [
      [day19, "2026-09-19T20:00:00Z"],
      [FIXTURE, "2026-09-20T20:00:00Z"],
    ] as const) {
      const outcome = await runImport(
        db,
        { content, fileName: "x.txt", fileSize: content.length, capturedAt: new Date(capturedAt) },
        { dryRun: false },
      );
      expect(outcome.ok && outcome.committed).toBe(true);
    }
  });
  afterAll(async () => {
    await handle?.close();
  });

  it("lists covered days", async () => {
    expect(await getCoveredDays(db)).toEqual(["2026-09-19", "2026-09-20"]);
  });

  it("builds the dashboard of a day", async () => {
    const d = await getDashboard(db, "2026-09-20", await getCoveredDays(db));
    expect(d.covered).toBe(true);
    expect(d.previousDay).toBe("2026-09-19");
    expect(d.current).toEqual({
      orders: 7,
      amountCents: 74_300,
      acquisitions: 3,
      migrations: 4,
      activated: 5,
      pending: 2,
      portability: 0,
      agencies: 6,
      sellers: 6,
    });
    expect(d.previous?.orders).toBe(3);
    expect(d.referenceAverage?.orders).toBe(3);
    expect(d.referenceAverage?.agencies).toBe(3);
    expect(d.monthToDate.metrics.orders).toBe(10);
    expect(d.monthToDate.previous.orders).toBe(0);
    expect(d.knownAgencies).toBe(7);

    expect(d.daily).toHaveLength(30);
    expect(d.daily.filter((p) => p.covered).map((p) => p.day)).toEqual(["2026-09-19", "2026-09-20"]);
    expect(d.daily.at(-1)).toMatchObject({ orders: 7, acquisitions: 3, migrations: 4, others: 0, amountCents: 74_300 });

    expect(d.agencies[0]).toMatchObject({ code: "CPD06B0303", orders: 2, amountCents: 9800, referenceAverage: 0 });
    expect(d.agencies.find((a) => a.code === "CPD06I1101")?.referenceAverage).toBe(1);
    expect(d.inactive.map((a) => a.code)).toEqual(["CPD06B9999"]);
    expect(d.inactive[0]).toMatchObject({ recentOrders: 1, lastOrderDate: "2026-09-19" });
    expect(d.newAgencies.map((a) => a.code).sort()).toEqual(["CPD06B0303", "CPD06B1505", "CPD06G0404", "CPD06S0606"]);
    expect(d.dormant).toEqual([]);
    expect(d.pending.map((p) => p.orderNumber)).toEqual(["31000004", "31000005"]);
    expect(d.offers[0]).toEqual({ label: "Forfait FLEXI 49dh 11GO+1H", orders: 3, amountCents: 14_700 });
  });

  it("computes per-agency statistics over a period", async () => {
    const rows = await getAgencyPeriodStats(db, { from: "2026-09-19", to: "2026-09-20" }, await getCoveredDays(db));
    expect(rows).toHaveLength(7);
    const ivory = rows.find((r) => r.code === "CPD06I1101")!;
    expect(ivory).toMatchObject({ orders: 2, activeDays: 2, previousOrders: 0, monthOrders: 2, daily: [1, 1] });
    const test = rows.find((r) => r.code === "CPD06B9999")!;
    expect(test).toMatchObject({ orders: 1, lastOrderDate: "2026-09-19", daily: [1, 0] });

    const detail = await getAgency(db, ivory.id);
    expect(detail).toMatchObject({ name: "IWACO IVORY", totalOrders: 2, firstOrderDate: "2026-09-19" });
    expect(await getAgencySellers(db, ivory.id, { from: "2026-09-19", to: "2026-09-20" })).toEqual([
      expect.objectContaining({ name: "YOUSSEF HAMDAN", orders: 2, amountCents: 9800, lastOrderDate: "2026-09-20" }),
    ]);
    const series = await getDailySeries(db, { from: "2026-09-18", to: "2026-09-20" }, { agencyId: ivory.id });
    expect(series.map((p) => [p.day, p.covered, p.orders])).toEqual([
      ["2026-09-18", false, 0],
      ["2026-09-19", true, 1],
      ["2026-09-20", true, 1],
    ]);
  });

  it("computes per-seller statistics", async () => {
    const rows = await getSellerPeriodStats(db, { from: "2026-09-20", to: "2026-09-20" });
    const hajar = rows.find((r) => r.name === "HAJAR LOUDIY")!;
    expect(hajar).toMatchObject({ orders: 2, previousOrders: 1, activeDays: 1 });
    expect(hajar.agencies.map((a) => a.name)).toEqual(["PDV iwaco CPD06B0303"]);
  });

  it("lists and filters orders", async () => {
    const range = { from: "2026-09-19", to: "2026-09-20" };
    expect((await listOrders(db, { range })).rows).toHaveLength(10);
    const migrations = await listOrders(db, { range, orderType: "Migration", status: "Activation" });
    expect(migrations.rows.map((r) => r.orderNumber)).toEqual(["31000004"]);
    const search = await listOrders(db, { range, search: "hamdan" });
    expect(search.rows.map((r) => r.orderNumber)).toEqual(["31000001", "30000001"]);
    const limited = await listOrders(db, { range, limit: 4 });
    expect(limited).toMatchObject({ truncated: true });
    expect(await getOrderFilterOptions(db)).toEqual({
      orderTypes: ["Acquisition", "Migration"],
      statuses: ["Activation", "Activée"],
      offerFamilies: ["Cameleon", "FTTH", "idar duo"],
    });
    expect((await getBreakdown(db, "order_type", range)).map((b) => [b.label, b.orders])).toEqual([
      ["Migration", 7],
      ["Acquisition", 3],
    ]);
  });

  it("lists imports, most recent first", async () => {
    const list = await listImports(db);
    expect(list.map((i) => [i.periodStart, i.rowCount])).toEqual([
      ["2026-09-20", 7],
      ["2026-09-19", 3],
    ]);
  });
});
