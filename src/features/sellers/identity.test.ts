import { count } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDatabase, type DatabaseHandle, type Db } from "@/db/client";
import { sellerAliases, sellers } from "@/db/schema";
import { nameSignature, nameWords, sameNameWords } from "@/lib/text";
import { aliasKey, loadSellerNames, resolveSellerNames } from "./identity";

describe("name comparison", () => {
  it("splits names into words without case or accents", () => {
    expect(nameWords("Élise  El-Fassi")).toEqual(["ELISE", "EL", "FASSI"]);
    expect(nameSignature(" - ")).toBe("");
  });

  it("recognises the same words in another order or spacing", () => {
    expect(sameNameWords("SARA Alami", "ALAMI  SARA")).toBe(true);
    expect(sameNameWords("Élise El-Fassi", "ELFASSI ELISE")).toBe(true);
    expect(sameNameWords("Lina Elhabibi", "EL HABIBI LINA")).toBe(true);
  });

  it("does not confuse names that only share their letters", () => {
    expect(sameNameWords("AMINE BENNANI", "IMANE BENNANI")).toBe(false);
    expect(sameNameWords("KARIM ALAMI", "IKRAM ALAMI")).toBe(false);
    expect(sameNameWords("Agent 12", "Agent 21")).toBe(false);
    expect(sameNameWords("ALAMI SARA", "ALAMI SARAH")).toBe(false);
    expect(sameNameWords("--", "??")).toBe(false);
  });

  it("still compares long names word by word", () => {
    const long = "A B C D E F G H";
    expect(sameNameWords(long, "H G F E D C B A")).toBe(true);
    expect(sameNameWords(long, "AB C D E F G H")).toBe(false);
  });
});

describe("resolveSellerNames", () => {
  let handle: DatabaseHandle;
  let db: Db;
  const sellerCount = async () => (await db.select({ n: count() }).from(sellers))[0].n;

  beforeAll(async () => {
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
  });
  afterAll(async () => {
    await handle?.close();
  });

  it("creates a seller and its alias for a name never seen", async () => {
    const ids = await resolveSellerNames(db, ["Sara Alami", "Omar Bennani"]);
    expect([...ids.keys()]).toEqual(["SARA ALAMI", "OMAR BENNANI"]);
    expect(await sellerCount()).toBe(2);
    const aliases = await db.select({ key: sellerAliases.key, label: sellerAliases.label }).from(sellerAliases);
    expect(aliases).toEqual(expect.arrayContaining([{ key: "SARA ALAMI", label: "Sara Alami" }]));
  });

  it("finds the same name again, whatever its case or spacing", async () => {
    const [first] = (await resolveSellerNames(db, ["Sara Alami"])).values();
    const again = await resolveSellerNames(db, ["  sara   ALAMI ", "Sara Alami"]);
    expect([...again.values()]).toEqual([first]);
    expect(await sellerCount()).toBe(2);
  });

  it("attaches another word order to the only seller written with the same words", async () => {
    const [sara] = (await resolveSellerNames(db, ["Sara Alami"])).values();
    const ids = await resolveSellerNames(db, ["ALAMI SARA"]);
    expect(ids.get(aliasKey("ALAMI SARA"))).toBe(sara);
    expect(await sellerCount()).toBe(2);
    expect((await loadSellerNames(db)).match("alami sara")).toEqual(new Set([sara]));
  });

  it("keeps apart two people whose names are anagrams, even in the same report", async () => {
    const before = await sellerCount();
    const ids = await resolveSellerNames(db, ["Amine Tazi", "Imane Tazi"]);
    expect(new Set(ids.values()).size).toBe(2);
    expect(await sellerCount()).toBe(before + 2);
    // A newcomer whose letters match an existing seller is a new seller too.
    const karim = await resolveSellerNames(db, ["Karim Tazi"]);
    const ikram = await resolveSellerNames(db, ["Ikram Tazi"]);
    expect([...karim.values()][0]).not.toBe([...ikram.values()][0]);
  });

  it("does not guess between two sellers written with the same words", async () => {
    const [{ id: a }, { id: b }] = await db
      .insert(sellers)
      .values([{ name: "NORA LAMI" }, { name: "LAMI NORA" }])
      .returning({ id: sellers.id });
    const before = await sellerCount();
    const resolved = (await resolveSellerNames(db, ["Lami  Nora"])).get(aliasKey("Lami Nora"))!;
    expect([a, b]).not.toContain(resolved);
    expect(await sellerCount()).toBe(before + 1);
  });

  it("groups two new spellings of the same person arriving together", async () => {
    const ids = await resolveSellerNames(db, ["Lina Chraibi", "CHRAIBI LINA"]);
    expect(new Set(ids.values()).size).toBe(1);
  });

  it("ignores empty names and never matches names without letters", async () => {
    expect((await resolveSellerNames(db, ["", "   "])).size).toBe(0);
    const ids = await resolveSellerNames(db, ["--", "??"]);
    expect(new Set(ids.values()).size).toBe(2);
  });
});
