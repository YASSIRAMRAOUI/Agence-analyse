import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { agencies, offers, orders, plans, productTypes } from "@/db/schema";
import { UserError } from "@/lib/form-state";
import { addForfaits, listForfaits, listUnknownOffers, removeForfait, saveForfait } from "./service";

describe("forfaits list", () => {
  let handle: DatabaseHandle;
  let db: Db;

  const rowCount = async (table: typeof offers | typeof plans | typeof productTypes) =>
    (await db.select({ n: count() }).from(table))[0].n;
  /** [offers, forfaits, lines] stored. */
  const stored = async () => [await rowCount(productTypes), await rowCount(plans), await rowCount(offers)];
  const add = (designation: string, type: string, plan: string | null) => saveForfait(db, null, { designation, type, plan });
  /** The list as the page shows it: [désignation, offre, forfait]. */
  const lines = async () => (await listForfaits(db)).map((f) => [f.designation, f.type, f.plan]);

  async function userError(attempt: Promise<unknown>): Promise<UserError> {
    const error: unknown = await attempt.then(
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
  beforeEach(async () => {
    await db.delete(orders);
    await db.delete(agencies);
    await db.delete(offers);
    await db.delete(plans);
    await db.delete(productTypes);
  });

  describe("saveForfait", () => {
    it("creates the offer and the forfait on first use, then reuses them whatever the case, accents or spaces", async () => {
      const first = await add("Forfait 1H + 11Go", "Prépayé", "Tic Tac");
      expect(await stored()).toEqual([1, 1, 1]);

      const second = await add("  Forfait 2H  +  22Go ", " PREPAYE ", "tic  tac");
      expect(await stored()).toEqual([1, 1, 2]);

      const list = await listForfaits(db);
      expect(list).toEqual([
        { id: first, designation: "Forfait 1H + 11Go", typeId: expect.any(Number), type: "Prépayé", plan: "Tic Tac" },
        { id: second, designation: "Forfait 2H + 22Go", typeId: list[0].typeId, type: "Prépayé", plan: "Tic Tac" },
      ]);
    });

    it("corrects the spelling of an offer or a forfait from one of its lines, for all of them", async () => {
      const first = await add("Fibre 20", "ftth", "20 mega");
      await add("Fibre 20 promo", "FTTH", "20 MEGA");
      // Adding a line never renames: the stored spelling is reused.
      expect(await lines()).toEqual([
        ["Fibre 20", "ftth", "20 mega"],
        ["Fibre 20 promo", "ftth", "20 mega"],
      ]);

      await saveForfait(db, first, { designation: "Fibre 20", type: "FTTH", plan: "20 Mega" });
      expect(await lines()).toEqual([
        ["Fibre 20", "FTTH", "20 Mega"],
        ["Fibre 20 promo", "FTTH", "20 Mega"],
      ]);
      expect(await stored()).toEqual([1, 1, 2]);
    });

    it("keeps a forfait inside its offer, and accepts a line without forfait", async () => {
      await add("Mobile 49", "PSP", "49");
      await add("Fixe 49", "ADSL", "49");
      await add("Pack de secours", "Service", null);
      await add("Pack de voyage", "Service", "   ");
      expect(await stored()).toEqual([3, 2, 4]);
      expect(await lines()).toEqual([
        ["Mobile 49", "PSP", "49"],
        ["Fixe 49", "ADSL", "49"],
        ["Pack de secours", "Service", null],
        ["Pack de voyage", "Service", null],
      ]);
    });

    it("lists by offer, numeric forfaits by value, named ones after them, lines without forfait last", async () => {
      await add("Fibre rapide", "FTTH", "100 Mega");
      await add("Mobile C", "PSP", "199");
      await add("Mobile sur mesure", "PSP", "Sur mesure");
      await add("Mobile B", "PSP", "49");
      await add("Mobile sans forfait", "PSP", null);
      await add("Mobile sans limite", "PSP", "Illimité");
      await add("Mobile A", "PSP", "49");
      await add("Fibre lente", "FTTH", "20 Mega");
      await add("Mobile D", "PSP", "1000");

      expect(await lines()).toEqual([
        ["Fibre rapide", "FTTH", "100 Mega"],
        ["Fibre lente", "FTTH", "20 Mega"],
        ["Mobile A", "PSP", "49"],
        ["Mobile B", "PSP", "49"],
        ["Mobile C", "PSP", "199"],
        ["Mobile D", "PSP", "1000"],
        ["Mobile sur mesure", "PSP", "Sur mesure"],
        ["Mobile sans limite", "PSP", "Illimité"],
        ["Mobile sans forfait", "PSP", null],
      ]);
    });

    it("refuses a designation that only differs by case, accents or spaces", async () => {
      const id = await add("Forfait Illimité 25 Go", "PSP", "199");
      const other = await add("Forfait Illimité 50 Go", "PSP", "249");

      const created = await userError(add("  forfait  ILLIMITE 25 go ", "FTTH", "20 Mega"));
      expect(created.field).toBe("designation");
      expect(created.message).toContain("Forfait Illimité 25 Go");

      const renamed = await userError(saveForfait(db, other, { designation: "FORFAIT ILLIMITE 25 GO", type: "PSP", plan: "249" }));
      expect(renamed.field).toBe("designation");

      // Nothing of the refused lines was stored, not even their offer.
      expect(await stored()).toEqual([1, 2, 2]);

      // A line may be written differently itself.
      await saveForfait(db, id, { designation: "FORFAIT ILLIMITÉ 25 GO", type: "PSP", plan: "199" });
      expect(await lines()).toEqual([
        ["FORFAIT ILLIMITÉ 25 GO", "PSP", "199"],
        ["Forfait Illimité 50 Go", "PSP", "249"],
      ]);
    });

    it("requires a designation and an offer", async () => {
      expect((await userError(add("   ", "PSP", "49"))).field).toBe("designation");
      expect((await userError(add("Mobile 49", "  ", "49"))).field).toBe("type");
      expect(await stored()).toEqual([0, 0, 0]);
    });

    it("moves a line to another offer or forfait, and drops those no line names any more", async () => {
      const small = await add("Fibre 20", "FTTH", "20 Mega");
      const large = await add("Fibre 50", "FTTH", "50 Mega");
      expect(await stored()).toEqual([1, 2, 2]);

      // Another forfait of the same offer: « 20 Mega » has no line left.
      await saveForfait(db, small, { designation: "Fibre 20", type: "ftth", plan: "50 MEGA" });
      expect(await stored()).toEqual([1, 1, 2]);
      expect((await db.select({ name: plans.name }).from(plans)).map((p) => p.name)).toEqual(["50 Mega"]);

      // Another offer, created for the occasion; FTTH still has a line.
      await saveForfait(db, small, { designation: "Cuivre 20", type: "ADSL", plan: null });
      expect(await stored()).toEqual([2, 1, 2]);

      // The last FTTH line leaves: the offer goes, with its forfait.
      await saveForfait(db, large, { designation: "Fibre 50", type: "ADSL", plan: "50 Mega" });
      expect(await stored()).toEqual([1, 1, 2]);
      const list = await listForfaits(db);
      expect(list.map((f) => [f.id, f.designation, f.type, f.plan])).toEqual([
        [large, "Fibre 50", "ADSL", "50 Mega"],
        [small, "Cuivre 20", "ADSL", null],
      ]);
      expect(new Set(list.map((f) => f.typeId)).size).toBe(1);
    });

    it("refuses to update a line that no longer exists, and stores nothing for it", async () => {
      await add("Mobile 49", "PSP", "49");
      const missing = await userError(saveForfait(db, 999_999, { designation: "Mobile 99", type: "Nouvelle offre", plan: "99" }));
      expect(missing.field).toBeUndefined();
      expect(await stored()).toEqual([1, 1, 1]);
    });
  });

  describe("removeForfait", () => {
    it("deletes the line, then the forfait and the offer nobody uses any more", async () => {
      const small = await add("Fibre 20", "FTTH", "20 Mega");
      const large = await add("Fibre 50", "FTTH", "50 Mega");
      await add("Mobile 49", "PSP", "49");

      await removeForfait(db, small);
      expect(await stored()).toEqual([2, 2, 2]);

      await removeForfait(db, large);
      expect(await stored()).toEqual([1, 1, 1]);
      expect(await lines()).toEqual([["Mobile 49", "PSP", "49"]]);

      // Deleting it again (two tabs open) changes nothing.
      await removeForfait(db, large);
      expect(await stored()).toEqual([1, 1, 1]);
    });
  });

  describe("addForfaits", () => {
    it("skips the designations already listed and keeps the first of two identical ones", async () => {
      await add("Forfait 1H + 11Go", "PSP", "49");

      const added = await addForfaits(db, [
        { designation: "FORFAIT 1h + 11GO", type: "IDAR", plan: "199" },
        { designation: "Duo Maison 199", type: "IDAR", plan: "IDAR 199" },
        { designation: "duo  maison 199", type: "PSP", plan: "99" },
        { designation: "Pack de secours", type: "Service", plan: null },
      ]);

      expect(added).toBe(2);
      expect(await lines()).toEqual([
        ["Forfait 1H + 11Go", "PSP", "49"],
        ["Duo Maison 199", "IDAR", "IDAR 199"],
        ["Pack de secours", "Service", null],
      ]);
      // The skipped lines created neither « 199 » under IDAR nor « 99 » under PSP.
      expect(await stored()).toEqual([3, 2, 3]);

      expect(await addForfaits(db, [{ designation: "Pack de Secours", type: "Service", plan: null }])).toBe(0);
    });
  });

  describe("listUnknownOffers", () => {
    it("counts the orders of followed agencies whose offer is not in the list", async () => {
      const [nord, sud, est] = await db
        .insert(agencies)
        .values([
          { code: "T0001", name: "NORD", label: "NORD" },
          { code: "T0002", name: "SUD", label: "SUD" },
          { code: "T0003", name: "EST", label: "EST", isActive: false },
        ])
        .returning({ id: agencies.id });
      await add("Forfait 1H + 11Go", "PSP", "49");

      let number = 0;
      const order = (agencyId: number | null, offer: string | null, startDate: string, removed = false) => ({
        orderNumber: `T-${++number}`,
        agencyId,
        offer,
        startDate,
        removedAt: removed ? new Date("2026-09-10T08:00:00Z") : null,
      });
      await db.insert(orders).values([
        // In the list, however the report writes it.
        order(nord.id, "Forfait 1H + 11Go", "2026-09-01"),
        order(nord.id, "FORFAIT 1h + 11go", "2026-09-06"),
        // One offer under two spellings, at two followed agencies.
        order(nord.id, "Offre Nouvelle 20Go", "2026-09-02"),
        order(sud.id, "Offre Nouvelle 20Go", "2026-09-03"),
        order(sud.id, "OFFRE  nouvelle 20GO", "2026-09-05"),
        // Not counted: removed from the report, sold elsewhere, or without agency.
        order(nord.id, "Offre Nouvelle 20Go", "2026-09-08", true),
        order(est.id, "Offre Nouvelle 20Go", "2026-09-09"),
        order(est.id, "Offre Ailleurs", "2026-09-02"),
        order(null, "Offre Sans Agence", "2026-09-02"),
        // No offer to speak of.
        order(nord.id, null, "2026-09-02"),
        order(nord.id, "  ", "2026-09-02"),
        order(sud.id, "Pack Découverte", "2026-09-04"),
        order(nord.id, "Abonnement Test", "2026-09-07"),
      ]);

      // Most sold first, then by name; the most frequent spelling names the offer.
      expect(await listUnknownOffers(db)).toEqual([
        { offer: "Offre Nouvelle 20Go", orders: 3, lastDay: "2026-09-05" },
        { offer: "Abonnement Test", orders: 1, lastDay: "2026-09-07" },
        { offer: "Pack Découverte", orders: 1, lastDay: "2026-09-04" },
      ]);

      // Adding the designation, under any spelling, takes the offer off the list.
      await add("offre nouvelle 20go", "PSP", "99");
      expect((await listUnknownOffers(db)).map((o) => o.offer)).toEqual(["Abonnement Test", "Pack Découverte"]);

      // So does no longer following the only agency that sold it.
      await db.update(agencies).set({ isActive: false }).where(eq(agencies.id, sud.id));
      expect((await listUnknownOffers(db)).map((o) => o.offer)).toEqual(["Abonnement Test"]);
    });

    it("is empty without orders", async () => {
      expect(await listUnknownOffers(db)).toEqual([]);
    });
  });
});
