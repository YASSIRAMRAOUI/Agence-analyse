/**
 * Users (sales people, "CDC"): one official name, a login, the agency they
 * work in, and the aliases under which the report's « Créé par » mentions
 * them (see ./identity.ts). The report creates a bare seller for every name
 * it meets; a user is a seller the app knows more about.
 */
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, objectives, orders, sellerAliases, sellers } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { UserError } from "@/lib/form-state";
import { cleanSpaces, sameNameWords } from "@/lib/text";
import { aliasKey, loadSellerNames } from "./identity";

export interface UserInput {
  name: string;
  login: string | null;
  /** One of the followed agencies, or none. */
  agencyId: number | null;
}

export interface UserRow {
  id: number;
  name: string;
  login: string | null;
  agencyId: number | null;
  agencyName: string | null;
  /** Other names under which the report designates the user (not their own name in another word order). */
  aliases: string[];
}

/**
 * The users the app shows: those of the followed agencies and those waiting
 * for an agency, plus anyone the report met at a followed agency who is not a
 * user yet (to be associated, merged or left alone).
 */
export async function listUsers(db: Db): Promise<UserRow[]> {
  const rows = await queryRows<Omit<UserRow, "aliases">>(
    db,
    sql`select s.id, s.name, s.login, a.id as "agencyId", a.name as "agencyName"
        from ${sellers} s
        left join ${agencies} a on a.id = s.agency_id and a.is_active
        where s.is_active
          and (a.id is not null
               or (s.agency_id is null
                   and (s.is_user
                        or exists (select 1 from ${orders} o join ${agencies} f on f.id = o.agency_id and f.is_active
                                   where o.seller_id = s.id and o.removed_at is null))))
        order by s.name`,
  );
  const aliases = await db
    .select({ sellerId: sellerAliases.sellerId, key: sellerAliases.key, label: sellerAliases.label })
    .from(sellerAliases)
    .orderBy(asc(sellerAliases.label));
  return rows.map((r) => ({
    ...r,
    aliases: aliases.filter((a) => a.sellerId === r.id && !sameNameWords(a.label, r.name)).map((a) => a.label),
  }));
}

async function assertFollowedAgency(db: Db, agencyId: number | null): Promise<void> {
  if (agencyId == null) return;
  const [agency] = await db.select({ isActive: agencies.isActive }).from(agencies).where(eq(agencies.id, agencyId));
  if (!agency?.isActive) throw new UserError("Agence introuvable.", "agencyId");
}

/**
 * Creates (`id` null) or updates a user. A new user whose name the report
 * already met (same words, in any order) takes over that seller and its
 * orders instead of becoming a second person.
 */
export async function saveUser(db: Db, id: number | null, input: UserInput): Promise<number> {
  const name = cleanSpaces(input.name);
  if (!name) throw new UserError("Le nom est obligatoire.", "name");
  await assertFollowedAgency(db, input.agencyId);
  const key = aliasKey(name);
  const values = { name, login: input.login?.trim() || null, agencyId: input.agencyId, isUser: true, isActive: true };

  return db.transaction(async (tx) => {
    const [owner] = await tx.select({ sellerId: sellerAliases.sellerId }).from(sellerAliases).where(eq(sellerAliases.key, key));
    if (id != null) {
      if (owner && owner.sellerId !== id) throw new UserError("Un autre utilisateur porte déjà ce nom.", "name");
      const updated = await tx.update(sellers).set({ ...values, updatedAt: new Date() }).where(eq(sellers.id, id)).returning({ id: sellers.id });
      if (updated.length === 0) throw new UserError("Utilisateur introuvable.");
      if (!owner) await tx.insert(sellerAliases).values({ key, label: name, sellerId: id });
      return id;
    }

    // The seller the report created under this name, when it names one person only.
    const candidates = owner ? [owner.sellerId] : [...(await loadSellerNames(tx)).match(name)];
    const sameWords = candidates.length === 1 ? candidates[0] : null;
    if (sameWords == null) {
      const [created] = await tx.insert(sellers).values(values).returning({ id: sellers.id });
      await tx.insert(sellerAliases).values({ key, label: name, sellerId: created.id });
      return created.id;
    }
    const [known] = await tx
      .select({ name: sellers.name, isUser: sellers.isUser, isActive: sellers.isActive })
      .from(sellers)
      .where(eq(sellers.id, sameWords));
    // Already a user: not a second one. A name only the reports know, or a removed user, is taken over.
    if (known.isActive && known.isUser) {
      throw new UserError(`L'utilisateur « ${known.name} » existe déjà.`, "name");
    }
    await tx.update(sellers).set({ ...values, updatedAt: new Date() }).where(eq(sellers.id, sameWords));
    if (!owner) await tx.insert(sellerAliases).values({ key, label: name, sellerId: sameWords });
    return sameWords;
  });
}

/** Attaches a user to one of the followed agencies, or detaches them (`agencyId` null). */
export async function attachUser(db: Db, id: number, agencyId: number | null): Promise<void> {
  await assertFollowedAgency(db, agencyId);
  const updated = await db
    .update(sellers)
    .set({ agencyId, ...(agencyId != null && { isUser: true, isActive: true }), updatedAt: new Date() })
    .where(eq(sellers.id, id))
    .returning({ id: sellers.id });
  if (updated.length === 0) throw new UserError("Utilisateur introuvable.");
}

/**
 * Removes a user. Someone the orders name is kept for the history, out of
 * every list and without agency; someone without order is deleted.
 */
export async function removeUser(db: Db, id: number): Promise<"deleted" | "archived"> {
  return db.transaction(async (tx) => {
    const [order] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.sellerId, id)).limit(1);
    if (!order) {
      await tx.delete(sellers).where(eq(sellers.id, id));
      return "deleted";
    }
    await tx.update(sellers).set({ isUser: false, isActive: false, agencyId: null, updatedAt: new Date() }).where(eq(sellers.id, id));
    return "archived";
  });
}

/**
 * Says that the seller `sourceId` is the user `targetId` under another name:
 * aliases, orders and objectives move to the user, then the source is deleted.
 */
export async function mergeUsers(db: Db, sourceId: number, targetId: number): Promise<void> {
  if (sourceId === targetId) throw new UserError("Choisissez un autre utilisateur.", "targetId");
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: sellers.id, login: sellers.login, agencyId: sellers.agencyId })
      .from(sellers)
      .where(inArray(sellers.id, [sourceId, targetId]));
    const source = rows.find((s) => s.id === sourceId);
    const target = rows.find((s) => s.id === targetId);
    if (!source || !target) throw new UserError("Utilisateur introuvable.");

    await tx.update(sellerAliases).set({ sellerId: targetId }).where(eq(sellerAliases.sellerId, sourceId));
    await tx.update(orders).set({ sellerId: targetId }).where(eq(orders.sellerId, sourceId));
    // For a month and an indicator both have, the user's objective is kept: the source's goes with the source.
    await tx.execute(
      sql`update ${objectives} o set seller_id = ${targetId}, updated_at = now()
          where o.seller_id = ${sourceId}
            and not exists (select 1 from ${objectives} kept
                            where kept.seller_id = ${targetId} and kept.month = o.month and kept.indicator_id = o.indicator_id)`,
    );
    // What only the source knew is kept: its login, its agency.
    await tx
      .update(sellers)
      .set({ login: target.login ?? source.login, agencyId: target.agencyId ?? source.agencyId, isUser: true, isActive: true, updatedAt: new Date() })
      .where(eq(sellers.id, targetId));
    await tx.delete(sellers).where(eq(sellers.id, sourceId));
  });
}
