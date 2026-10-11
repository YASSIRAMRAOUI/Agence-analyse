import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { agencies, orders, sellers } from "@/db/schema";
import { UserError } from "@/lib/form-state";
import { agencyCode, removeAgency, saveAgency } from "./service";
import { listUsers } from "@/features/sellers/service";

describe("agencyCode", () => {
  it("writes a code as reports print it: upper case, without spaces", () => {
    expect(agencyCode("CPD06B0001")).toBe("CPD06B0001");
    expect(agencyCode("  cpd06 b0001 ")).toBe("CPD06B0001");
  });

  it("reads an empty code as no code", () => {
    expect(agencyCode(null)).toBeNull();
    expect(agencyCode("")).toBeNull();
    expect(agencyCode("   ")).toBeNull();
  });
});

describe("agencies service", () => {
  let handle: DatabaseHandle;
  let db: Db;

  const agencyById = async (id: number) => (await db.select().from(agencies).where(eq(agencies.id, id))).at(0);
  const sellerById = async (id: number) => (await db.select().from(sellers).where(eq(sellers.id, id))).at(0);
  const agencyCount = async () => (await db.select({ n: count() }).from(agencies))[0].n;

  /** An agency a daily report brought: known by its code, not followed. */
  async function reported(code: string, label: string): Promise<number> {
    const [row] = await db.insert(agencies).values({ code, label, name: label, isActive: false }).returning({ id: agencies.id });
    return row.id;
  }

  async function user(name: string, agencyId: number): Promise<number> {
    const [row] = await db.insert(sellers).values({ name, agencyId, isUser: true }).returning({ id: sellers.id });
    return row.id;
  }

  /** The error a refused change throws; fails when the change went through. */
  async function refusal(change: Promise<unknown>): Promise<UserError> {
    const error = await change.then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(UserError);
    return error as UserError;
  }

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
  });
  afterAll(async () => {
    await handle?.close();
  });

  it("creates a followed agency with a normalised code and a clean name", async () => {
    const id = await saveAgency(db, null, { code: " cpd06 b0001 ", name: "  NORD   Centre " });
    expect(await agencyById(id)).toMatchObject({ code: "CPD06B0001", name: "NORD Centre", label: "NORD Centre", isActive: true });
  });

  it("requires a name and a code", async () => {
    const before = await agencyCount();
    expect((await refusal(saveAgency(db, null, { code: "CPD06B0100", name: "   " }))).field).toBe("name");
    // Without its code an agency would never receive the orders of the reports.
    expect((await refusal(saveAgency(db, null, { code: null, name: "KIOSQUE A" }))).field).toBe("code");
    expect((await refusal(saveAgency(db, null, { code: "  ", name: "KIOSQUE B" }))).field).toBe("code");
    expect(await agencyCount()).toBe(before);
  });

  it("follows and renames the agency a report already brought under that code", async () => {
    const known = await reported("CPD06B0002", "PDV B0002");
    const before = await agencyCount();

    const id = await saveAgency(db, null, { code: "cpd06b0002", name: "SUD" });

    expect(id).toBe(known);
    expect(await agencyCount()).toBe(before);
    // The label stays what the report printed.
    expect(await agencyById(known)).toMatchObject({ code: "CPD06B0002", name: "SUD", label: "PDV B0002", isActive: true });
  });

  it("refuses a code that another followed agency already has", async () => {
    await saveAgency(db, null, { code: "CPD06B0003", name: "EST" });
    const before = await agencyCount();

    const error = await refusal(saveAgency(db, null, { code: "cpd06 b0003", name: "EST BIS" }));

    expect(error.field).toBe("code");
    expect(error.message).toContain("EST");
    expect(await agencyCount()).toBe(before);
  });

  it("updates the code and the name of an agency", async () => {
    const id = await saveAgency(db, null, { code: "CPD06B0004", name: "OUEST" });

    expect(await saveAgency(db, id, { code: "cpd06b0044", name: " OUEST  Gare " })).toBe(id);
    expect(await agencyById(id)).toMatchObject({ code: "CPD06B0044", name: "OUEST Gare", isActive: true });

    // Keeping its own code is not a duplicate.
    await saveAgency(db, id, { code: "CPD06B0044", name: "OUEST" });
    expect(await agencyById(id)).toMatchObject({ code: "CPD06B0044", name: "OUEST" });

    expect((await refusal(saveAgency(db, id + 1000, { code: "CPD06B0999", name: "AILLEURS" }))).field).toBeUndefined();
  });

  it("refuses to give an agency the code of another followed agency", async () => {
    const id = await saveAgency(db, null, { code: "CPD06B0005", name: "CENTRE" });
    await saveAgency(db, null, { code: "CPD06B0006", name: "PORT" });

    expect((await refusal(saveAgency(db, id, { code: "cpd06b0006", name: "CENTRE" }))).field).toBe("code");
    expect(await agencyById(id)).toMatchObject({ code: "CPD06B0005", name: "CENTRE" });
  });

  it("corrects an agency to the code a report brought: that agency takes its place, with its users", async () => {
    // Created with a typo in its code: the report's orders went to the agency it created itself.
    const typo = await saveAgency(db, null, { code: "CPD06B0070", name: "GARE" });
    const lina = await user("LINA CHRAIBI", typo);
    const real = await reported("CPD06B0007", "Agences CPD06B0007 GARE");
    await db.insert(orders).values({ orderNumber: "31007001", agencyId: real, startDate: "2026-09-20" });

    expect(await saveAgency(db, typo, { code: "cpd06b0007", name: "GARE" })).toBe(real);

    expect(await agencyById(real)).toMatchObject({ code: "CPD06B0007", name: "GARE", isActive: true });
    expect(await agencyById(typo)).toBeUndefined();
    expect(await sellerById(lina)).toMatchObject({ agencyId: real });
  });

  it("deletes an agency that has no order; its users stay, without agency", async () => {
    const id = await saveAgency(db, null, { code: "CPD06B0008", name: "PLAGE" });
    const omar = await user("OMAR BENNANI", id);

    expect(await removeAgency(db, id)).toBe("deleted");

    expect(await agencyById(id)).toBeUndefined();
    expect(await sellerById(omar)).toMatchObject({ name: "OMAR BENNANI", agencyId: null });
  });

  it("only unfollows an agency that has orders, and detaches its users", async () => {
    const id = await saveAgency(db, null, { code: "CPD06B0009", name: "MARCHE" });
    const sara = await user("SARA ALAMI", id);
    await db.insert(orders).values({ orderNumber: "31009001", agencyId: id, sellerId: sara, startDate: "2026-09-20" });

    expect(await removeAgency(db, id)).toBe("unfollowed");

    expect(await agencyById(id)).toMatchObject({ code: "CPD06B0009", name: "MARCHE", isActive: false });
    expect(await sellerById(sara)).toMatchObject({ agencyId: null, isActive: true });
    // Still a user, to be associated to another agency.
    expect((await listUsers(db)).find((u) => u.id === sara)).toMatchObject({ name: "SARA ALAMI", agencyId: null });
    const [order] = await db.select().from(orders).where(eq(orders.orderNumber, "31009001"));
    expect(order).toMatchObject({ agencyId: id, sellerId: sara });

    // Adding its code again follows it back, with its orders.
    expect(await saveAgency(db, null, { code: "CPD06B0009", name: "MARCHE" })).toBe(id);
    expect((await agencyById(id))?.isActive).toBe(true);
  });
});
