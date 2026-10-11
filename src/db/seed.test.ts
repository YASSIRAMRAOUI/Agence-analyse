import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { asc, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listForfaits, removeForfait } from "@/features/forfaits/service";
import { offerKey } from "@/features/tracking/classify";
import { openDatabase, type DatabaseHandle, type Db } from "./client";
import { agencies, productTypes, seeds, sellers } from "./schema";
import { applySeeds } from "./seed";
import { SEED_AGENCIES, SEED_FORFAITS } from "./seed-data";

describe("applySeeds", () => {
  let handle: DatabaseHandle;
  let db: Db;
  let dir: string;
  /** Never the real data/seed/utilisateurs.json: every call names its own file. */
  let noUsersFile: string;
  let usersFile: string;
  /** Agency a daily report created before the seed: unfollowed, under the report's label. */
  let reported: number;

  const seedKeys = new Set(SEED_FORFAITS.map((f) => offerKey(f.designation)));
  const appliedParts = async () => (await db.select({ name: seeds.name }).from(seeds)).map((s) => s.name).sort();
  const agencyRows = () =>
    db.select({ id: agencies.id, code: agencies.code, name: agencies.name, label: agencies.label, isActive: agencies.isActive }).from(agencies);
  const userCount = async () => (await db.select({ n: count() }).from(sellers))[0].n;

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "agenc-seed-"));
    noUsersFile = path.join(dir, "absent.json");
    usersFile = path.join(dir, "utilisateurs.json");
    handle = await openDatabase({ dataDir: "memory://" });
    db = handle.db;
    [{ id: reported }] = await db
      .insert(agencies)
      .values({ code: SEED_AGENCIES[0].code, label: "PDV NORD B0001", name: "PDV NORD B0001", isActive: false })
      .returning({ id: agencies.id });
  });
  afterAll(async () => {
    await handle?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("follows the seed agencies and loads the forfaits", async () => {
    expect(await applySeeds(db, { usersFile: noUsersFile })).toEqual(["agences", "forfaits"]);

    const rows = await agencyRows();
    expect(rows).toHaveLength(SEED_AGENCIES.length);
    expect(rows.every((a) => a.isActive)).toBe(true);
    expect(rows.map((a) => `${a.code} ${a.name}`).sort()).toEqual(SEED_AGENCIES.map((a) => `${a.code} ${a.name}`).sort());

    const list = await listForfaits(db);
    expect(list).toHaveLength(seedKeys.size);
    expect(new Set(list.map((f) => offerKey(f.designation)))).toEqual(seedKeys);
    const [example] = SEED_FORFAITS;
    expect(list).toContainEqual(expect.objectContaining({ designation: example.designation, type: example.type, plan: example.plan }));

    const types = await db.select({ name: productTypes.name }).from(productTypes).orderBy(asc(productTypes.sortOrder));
    expect(types.map((t) => t.name)).toEqual(["PSP", "IDAR", "5G", "FTTH", "ADSL", "Prépayé", "Service"]);
  });

  it("follows and renames the agency a report had already created, instead of adding a second one", async () => {
    const [{ code, name }] = SEED_AGENCIES;
    const sameCode = (await agencyRows()).filter((a) => a.code === code);
    expect(sameCode).toEqual([{ id: reported, code, name, label: "PDV NORD B0001", isActive: true }]);
  });

  it("creates no user, and leaves that part to apply, as long as the users file is missing", async () => {
    expect(await userCount()).toBe(0);
    expect(await appliedParts()).toEqual(["agences", "forfaits"]);
  });

  it("applies nothing the second time, and brings back nothing the user removed in between", async () => {
    const [deleted, unfollowed] = SEED_AGENCIES.slice(-2);
    await db.delete(agencies).where(eq(agencies.code, deleted.code));
    await db.update(agencies).set({ isActive: false }).where(eq(agencies.code, unfollowed.code));
    const [forfait] = await listForfaits(db);
    await removeForfait(db, forfait.id);

    expect(await applySeeds(db, { usersFile: noUsersFile })).toEqual([]);

    const rows = await agencyRows();
    expect(rows).toHaveLength(SEED_AGENCIES.length - 1);
    expect(rows.some((a) => a.code === deleted.code)).toBe(false);
    expect(rows.filter((a) => !a.isActive).map((a) => a.code)).toEqual([unfollowed.code]);

    const list = await listForfaits(db);
    expect(list).toHaveLength(seedKeys.size - 1);
    expect(list.some((f) => offerKey(f.designation) === offerKey(forfait.designation))).toBe(false);
  });

  it("loads the users file once it is there, each user in their agency", async () => {
    const [first, second] = SEED_AGENCIES;
    writeFileSync(
      usersFile,
      JSON.stringify([
        { agence: first.name.toLowerCase(), nom: "SARA ALAMI", login: "sara.alami" },
        { agence: second.name, nom: "OMAR BENNANI" },
        { agence: "AGENCE INCONNUE", nom: "LINA CHRAIBI", login: null },
        // Listed twice: one user.
        { agence: second.name, nom: "Sara  Alami" },
      ]),
    );

    expect(await applySeeds(db, { usersFile })).toEqual(["utilisateurs"]);

    const users = await db
      .select({ name: sellers.name, login: sellers.login, agency: agencies.name })
      .from(sellers)
      .leftJoin(agencies, eq(agencies.id, sellers.agencyId))
      .orderBy(asc(sellers.name));
    expect(users).toEqual([
      { name: "LINA CHRAIBI", login: null, agency: null },
      { name: "OMAR BENNANI", login: null, agency: second.name },
      { name: "SARA ALAMI", login: "sara.alami", agency: first.name },
    ]);

    expect(await applySeeds(db, { usersFile })).toEqual([]);
    expect(await userCount()).toBe(3);
    expect(await appliedParts()).toEqual(["agences", "forfaits", "utilisateurs"]);
  });
});
