/**
 * Who a report name ("Créé par") is. A seller keeps one official name and any
 * number of aliases: the names under which reports mention them.
 */
import { inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { sellerAliases, sellers } from "@/db/schema";
import { cleanSpaces, nameKey, nameSignature, sameNameWords } from "@/lib/text";

/** Key of a report name in `seller_aliases`. */
export const aliasKey = nameKey;

/**
 * Returns the seller of each report name (by alias key), creating what is
 * missing: a name never seen is attached to the only seller written with the
 * same words (in another order or spacing), otherwise it becomes a new seller.
 */
export async function resolveSellerNames(db: Db, names: Iterable<string>): Promise<Map<string, number>> {
  const labels = new Map<string, string>();
  for (const name of names) {
    const label = cleanSpaces(name);
    if (label && !labels.has(aliasKey(label))) labels.set(aliasKey(label), label);
  }
  const ids = new Map<string, number>();
  if (labels.size === 0) return ids;

  const keys = [...labels.keys()];
  for (let i = 0; i < keys.length; i += 1000) {
    const known = await db
      .select({ key: sellerAliases.key, sellerId: sellerAliases.sellerId })
      .from(sellerAliases)
      .where(inArray(sellerAliases.key, keys.slice(i, i + 1000)));
    for (const alias of known) ids.set(alias.key, alias.sellerId);
  }
  const missing = keys.filter((key) => !ids.has(key));
  if (missing.length === 0) return ids;

  const index = await loadSellerNames(db);
  for (const key of missing) {
    const label = labels.get(key)!;
    const candidates = index.match(label);
    let sellerId: number;
    if (candidates.size === 1) {
      [sellerId] = candidates;
    } else {
      [{ id: sellerId }] = await db.insert(sellers).values({ name: label }).returning({ id: sellers.id });
    }
    index.add(label, sellerId);
    await db.insert(sellerAliases).values({ key, label, sellerId });
    ids.set(key, sellerId);
  }
  return ids;
}

/** Names and aliases of every seller, to recognise a person written differently. */
export interface SellerNames {
  /** Sellers already written with the same words as `label`, in any order or spacing. */
  match(label: string): Set<number>;
  add(label: string, sellerId: number): void;
}

export async function loadSellerNames(db: Db): Promise<SellerNames> {
  // Names sharing their letters are few: compare words only within such a group.
  const bySignature = new Map<string, { label: string; sellerId: number }[]>();
  const add = (label: string, sellerId: number) => {
    const signature = nameSignature(label);
    if (signature === "") return;
    const group = bySignature.get(signature);
    if (group) group.push({ label, sellerId });
    else bySignature.set(signature, [{ label, sellerId }]);
  };
  for (const s of await db.select({ id: sellers.id, name: sellers.name }).from(sellers)) add(s.name, s.id);
  for (const a of await db.select({ label: sellerAliases.label, sellerId: sellerAliases.sellerId }).from(sellerAliases)) {
    add(a.label, a.sellerId);
  }
  return {
    add,
    match(label) {
      const group = bySignature.get(nameSignature(label)) ?? [];
      return new Set(group.filter((entry) => sameNameWords(entry.label, label)).map((entry) => entry.sellerId));
    },
  };
}
