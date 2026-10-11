import { asc, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { agencies, indicators, objectives, orders, sellerAliases, sellers } from "@/db/schema";
import { UserError } from "@/lib/form-state";
import { aliasKey, resolveSellerNames } from "./identity";
import { attachUser, listUsers, mergeUsers, removeUser, saveUser } from "./service";

const MONTH = "2026-09-01";
const UNKNOWN_ID = 999_999;

describe("users", () => {
  let handle: DatabaseHandle;
  let db: Db;
  /** Followed agencies. */
  let nord: number;
  let sud: number;
  /** An agency the reports mention and the user does not follow. */
  let est: number;
  let orderNumber = 0;

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
    const created = await db
      .insert(agencies)
      .values([
        { code: "N01", label: "NORD", name: "NORD" },
        { code: "S01", label: "SUD", name: "SUD" },
        { code: "E01", label: "EST", name: "EST", isActive: false },
      ])
      .returning({ id: agencies.id, name: agencies.name });
    const idOf = (name: string) => created.find((a) => a.name === name)!.id;
    [nord, sud, est] = [idOf("NORD"), idOf("SUD"), idOf("EST")];
  });
  afterAll(async () => {
    await handle?.close();
  });

  const sellerCount = async () => (await db.select({ n: count() }).from(sellers))[0].n;
  const sellerRow = async (id: number) => (await db.select().from(sellers).where(eq(sellers.id, id)))[0];
  const listed = async (id: number) => (await listUsers(db)).find((u) => u.id === id);
  const aliasesOf = (id: number) =>
    db
      .select({ key: sellerAliases.key, label: sellerAliases.label })
      .from(sellerAliases)
      .where(eq(sellerAliases.sellerId, id))
      .orderBy(asc(sellerAliases.key));
  const ordersOf = async (id: number) =>
    (await db.select({ id: orders.id }).from(orders).where(eq(orders.sellerId, id)).orderBy(asc(orders.id))).map((o) => o.id);

  /** The seller a report gives a name of its « Créé par » column: a bare one when the name is new. */
  async function metByReport(name: string): Promise<number> {
    return (await resolveSellerNames(db, [name])).get(aliasKey(name))!;
  }

  async function addOrder(sellerId: number, agencyId: number, removed = false): Promise<number> {
    const [order] = await db
      .insert(orders)
      .values({
        orderNumber: `CMD-${++orderNumber}`,
        startDate: "2026-09-14",
        sellerId,
        agencyId,
        removedAt: removed ? new Date("2026-09-15T08:00:00Z") : null,
      })
      .returning({ id: orders.id });
    return order.id;
  }

  /** The `UserError` a refused change throws. */
  async function userError(attempt: Promise<unknown>): Promise<UserError> {
    const error: unknown = await attempt.then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(UserError);
    return error as UserError;
  }

  it("creates a user with their agency, their login and their alias", async () => {
    const id = await saveUser(db, null, { name: "  Sara   Alami ", login: " sara.alami ", agencyId: nord });
    expect(await listed(id)).toEqual({ id, name: "Sara Alami", login: "sara.alami", agencyId: nord, agencyName: "NORD", aliases: [] });
    expect(await aliasesOf(id)).toEqual([{ key: "SARA ALAMI", label: "Sara Alami" }]);
    // The next report recognises the user under that name.
    expect(await metByReport("SARA ALAMI")).toBe(id);
  });

  it("requires a name", async () => {
    const before = await sellerCount();
    expect((await userError(saveUser(db, null, { name: "   ", login: null, agencyId: null }))).field).toBe("name");
    expect(await sellerCount()).toBe(before);
  });

  it("adopts the seller the report already met under the same words", async () => {
    const met = await metByReport("BENNANI OMAR");
    const order = await addOrder(met, nord);
    const before = await sellerCount();

    const id = await saveUser(db, null, { name: "Omar Bennani", login: "omar.bennani", agencyId: sud });
    expect(id).toBe(met);
    expect(await sellerCount()).toBe(before);
    expect(await ordersOf(id)).toEqual([order]);
    // The new official name replaces the report's, which stays recognised without being shown: it is the same words.
    expect(await listed(id)).toEqual({
      id,
      name: "Omar Bennani",
      login: "omar.bennani",
      agencyId: sud,
      agencyName: "SUD",
      aliases: [],
    });
    expect((await aliasesOf(id)).map((a) => a.key)).toEqual(["BENNANI OMAR", "OMAR BENNANI"]);
  });

  it("keeps a user without agency in the list, whatever the reports say afterwards", async () => {
    const id = await saveUser(db, null, { name: "Sara Idrissi", login: null, agencyId: null });
    expect(await listed(id)).toMatchObject({ name: "Sara Idrissi", agencyId: null });

    // A report names the same person at an agency the user does not follow.
    expect(await metByReport("IDRISSI Sara")).toBe(id);
    await addOrder(id, est);
    expect(await listed(id)).toMatchObject({ name: "Sara Idrissi", agencyId: null });
  });

  it("makes a user of a name the reports only met elsewhere", async () => {
    const met = await metByReport("KARIM IDRISSI");
    await addOrder(met, est);
    expect(await listed(met)).toBeUndefined();

    expect(await saveUser(db, null, { name: "Karim Idrissi", login: null, agencyId: null })).toBe(met);
    expect(await listed(met)).toMatchObject({ name: "Karim Idrissi", agencyId: null });
    // Now a user: adding the name again is refused instead of answering "added" for nothing.
    expect((await userError(saveUser(db, null, { name: "IDRISSI KARIM", login: null, agencyId: nord }))).field).toBe("name");
  });

  it("refuses a second user under the name of one who has an agency or a login", async () => {
    const withAgency = await saveUser(db, null, { name: "Lina Chraibi", login: null, agencyId: nord });
    const withLogin = await saveUser(db, null, { name: "Nora Lami", login: "nora.lami", agencyId: null });
    const before = await sellerCount();

    for (const name of ["Lina Chraibi", "CHRAIBI LINA", "lami  nora"]) {
      const error = await userError(saveUser(db, null, { name, login: "autre.login", agencyId: sud }));
      expect(error.field).toBe("name");
    }
    expect(await sellerCount()).toBe(before);
    expect(await listed(withAgency)).toMatchObject({ name: "Lina Chraibi", login: null, agencyId: nord });
    expect(await listed(withLogin)).toMatchObject({ name: "Nora Lami", login: "nora.lami", agencyId: null });
  });

  it("renames a user and keeps the name the report knows", async () => {
    const id = await saveUser(db, null, { name: "Amine Tazi", login: null, agencyId: nord });
    expect(await saveUser(db, id, { name: "Amine Tazi Alami", login: "amine.tazi", agencyId: sud })).toBe(id);
    expect(await listed(id)).toEqual({
      id,
      name: "Amine Tazi Alami",
      login: "amine.tazi",
      agencyId: sud,
      agencyName: "SUD",
      aliases: ["Amine Tazi"],
    });
    expect(await metByReport("AMINE TAZI")).toBe(id);

    // Saving again without renaming adds no alias.
    await saveUser(db, id, { name: "Amine Tazi Alami", login: "amine.tazi", agencyId: sud });
    expect((await aliasesOf(id)).map((a) => a.key)).toEqual(["AMINE TAZI", "AMINE TAZI ALAMI"]);
  });

  it("refuses to rename a user to the name of another, or to update a user who is gone", async () => {
    const id = await saveUser(db, null, { name: "Imane Tazi", login: null, agencyId: nord });
    await saveUser(db, null, { name: "Karim Tazi", login: null, agencyId: nord });

    expect((await userError(saveUser(db, id, { name: "KARIM TAZI", login: null, agencyId: nord }))).field).toBe("name");
    expect(await listed(id)).toMatchObject({ name: "Imane Tazi" });

    expect((await userError(saveUser(db, UNKNOWN_ID, { name: "Ikram Tazi", login: null, agencyId: nord }))).field).toBeUndefined();
    expect(await aliasesOf(UNKNOWN_ID)).toEqual([]);
    expect((await listUsers(db)).some((u) => u.name === "Ikram Tazi")).toBe(false);
  });

  it("only accepts an agency the user follows", async () => {
    const before = await sellerCount();
    for (const agencyId of [est, UNKNOWN_ID]) {
      expect((await userError(saveUser(db, null, { name: "Élise El-Fassi", login: null, agencyId }))).field).toBe("agencyId");
    }
    expect(await sellerCount()).toBe(before);

    const id = await saveUser(db, null, { name: "Élise El-Fassi", login: null, agencyId: nord });
    expect((await userError(saveUser(db, id, { name: "Élise El-Fassi", login: null, agencyId: est }))).field).toBe("agencyId");
    expect((await userError(attachUser(db, id, est))).field).toBe("agencyId");
    expect(await listed(id)).toMatchObject({ agencyId: nord, agencyName: "NORD" });
  });

  it("attaches a user to an agency and detaches them", async () => {
    const id = await saveUser(db, null, { name: "Lina Elhabibi", login: null, agencyId: null });
    expect(await listed(id)).toMatchObject({ agencyId: null, agencyName: null });

    await attachUser(db, id, sud);
    expect(await listed(id)).toMatchObject({ agencyId: sud, agencyName: "SUD" });

    await attachUser(db, id, null);
    expect(await listed(id)).toMatchObject({ agencyId: null, agencyName: null });

    expect((await userError(attachUser(db, UNKNOWN_ID, sud))).field).toBeUndefined();
  });

  it("deletes a user without order", async () => {
    const id = await saveUser(db, null, { name: "Sara Bennani", login: "sara.bennani", agencyId: nord });
    expect(await removeUser(db, id)).toBe("deleted");
    expect(await sellerRow(id)).toBeUndefined();
    expect(await aliasesOf(id)).toEqual([]);
    expect(await listed(id)).toBeUndefined();
  });

  it("archives a user the orders name, out of the list", async () => {
    const id = await saveUser(db, null, { name: "Omar Alami", login: "omar.alami", agencyId: nord });
    const order = await addOrder(id, nord);

    expect(await removeUser(db, id)).toBe("archived");
    expect(await sellerRow(id)).toMatchObject({ name: "Omar Alami", isActive: false, agencyId: null });
    expect(await ordersOf(id)).toEqual([order]);
    expect(await listed(id)).toBeUndefined();
    // Reports still name the same person.
    expect(await metByReport("OMAR ALAMI")).toBe(id);

    // Added again, the user comes back with their orders.
    expect(await saveUser(db, null, { name: "Omar Alami", login: null, agencyId: sud })).toBe(id);
    expect(await sellerRow(id)).toMatchObject({ isActive: true, agencyId: sud });
    expect(await listed(id)).toMatchObject({ agencyId: sud, agencyName: "SUD" });
  });

  it("lists the unattached sellers met at a followed agency, not those of the other agencies", async () => {
    const atFollowed = await metByReport("LINA TAZI");
    await addOrder(atFollowed, est);
    await addOrder(atFollowed, nord);
    const elsewhere = await metByReport("NORA CHRAIBI");
    await addOrder(elsewhere, est);
    // An order the reports no longer list does not count.
    const removedOnly = await metByReport("KARIM ALAMI");
    await addOrder(removedOnly, nord, true);

    const ids = (await listUsers(db)).map((u) => u.id);
    expect(ids).toContain(atFollowed);
    expect(ids).not.toContain(elsewhere);
    expect(ids).not.toContain(removedOnly);
    expect(await listed(atFollowed)).toEqual({
      id: atFollowed,
      name: "LINA TAZI",
      login: null,
      agencyId: null,
      agencyName: null,
      aliases: [],
    });

    // Once attached to a followed agency, a seller is listed wherever they sold.
    await attachUser(db, elsewhere, sud);
    expect(await listed(elsewhere)).toMatchObject({ name: "NORA CHRAIBI", agencyId: sud });
  });

  it("merges a user into another: aliases, orders and objectives move, the source is deleted", async () => {
    const created = await db
      .insert(indicators)
      .values([{ name: "PSP" }, { name: "FTTH" }])
      .returning({ id: indicators.id, name: indicators.name });
    const [psp, ftth] = ["PSP", "FTTH"].map((name) => created.find((i) => i.name === name)!);
    const target = await saveUser(db, null, { name: "Imane Bennani", login: null, agencyId: nord });
    const source = await saveUser(db, null, { name: "I. BENNANI", login: "imane.bennani", agencyId: null });
    expect(source).not.toBe(target);
    const kept = await addOrder(target, nord);
    const moved = [await addOrder(source, nord), await addOrder(source, sud)];
    await db.insert(objectives).values([
      { month: MONTH, sellerId: target, indicatorId: psp.id, agencyId: nord, value: 20 },
      { month: MONTH, sellerId: source, indicatorId: psp.id, agencyId: nord, value: 10 },
      { month: MONTH, sellerId: source, indicatorId: ftth.id, agencyId: nord, value: 5 },
    ]);

    await mergeUsers(db, source, target);

    expect(await sellerRow(source)).toBeUndefined();
    expect(await listed(source)).toBeUndefined();
    // The source's login fills the target's missing one.
    expect(await listed(target)).toEqual({
      id: target,
      name: "Imane Bennani",
      login: "imane.bennani",
      agencyId: nord,
      agencyName: "NORD",
      aliases: ["I. BENNANI"],
    });
    expect(await metByReport("I. BENNANI")).toBe(target);
    expect(await ordersOf(target)).toEqual([kept, ...moved]);
    // For the indicator both had, the target's objective is kept.
    const goals = await db
      .select({ sellerId: objectives.sellerId, indicatorId: objectives.indicatorId, value: objectives.value })
      .from(objectives)
      .where(eq(objectives.month, MONTH))
      .orderBy(asc(objectives.value));
    expect(goals).toEqual([
      { sellerId: target, indicatorId: ftth.id, value: 5 },
      { sellerId: target, indicatorId: psp.id, value: 20 },
    ]);
  });

  it("keeps the target's login when merging", async () => {
    const target = await saveUser(db, null, { name: "Karim Chraibi", login: "karim.chraibi", agencyId: sud });
    const source = await saveUser(db, null, { name: "K. CHRAIBI", login: "k.chraibi", agencyId: null });
    await mergeUsers(db, source, target);
    expect(await listed(target)).toMatchObject({ login: "karim.chraibi", agencyId: sud, aliases: ["K. CHRAIBI"] });
  });

  it("gives the kept user the agency and the login only the merged one had", async () => {
    // The report's spelling, never associated, is the one kept; the user created by hand is merged into it.
    const target = await metByReport("L. BENNANI");
    await addOrder(target, nord);
    const source = await saveUser(db, null, { name: "Lina Bennani", login: "lina.bennani", agencyId: sud });
    await mergeUsers(db, source, target);
    expect(await listed(target)).toMatchObject({ name: "L. BENNANI", login: "lina.bennani", agencyId: sud, aliases: ["Lina Bennani"] });
    expect(await sellerRow(target)).toMatchObject({ isUser: true });
  });

  it("refuses to merge a user with themselves or with someone unknown", async () => {
    const id = await saveUser(db, null, { name: "Nora Tazi", login: null, agencyId: nord });
    const order = await addOrder(id, nord);

    expect((await userError(mergeUsers(db, id, id))).field).toBe("targetId");
    expect((await userError(mergeUsers(db, id, UNKNOWN_ID))).field).toBeUndefined();
    expect((await userError(mergeUsers(db, UNKNOWN_ID, id))).field).toBeUndefined();

    expect(await listed(id)).toMatchObject({ name: "Nora Tazi", agencyId: nord, aliases: [] });
    expect(await ordersOf(id)).toEqual([order]);
  });
});
