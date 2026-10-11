/**
 * Forfaits: what the agencies sell. One line per offer name as the daily
 * report prints it (« désignation »), with its offer (PSP, FTTH…) and its
 * forfait (49, 99, 20 Mega…). An order whose offer is not in the list is not
 * counted as a sale.
 *
 * Offers and forfaits are stored once (`product_types`, `plans`) and exist
 * only through the lines that name them.
 */
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, offers, orders, plans, productTypes } from "@/db/schema";
import { queryRows } from "@/db/sql";
import { offerKey } from "@/features/tracking/classify";
import { UserError } from "@/lib/form-state";
import { cleanSpaces, normalizeLabel } from "@/lib/text";

export interface ForfaitRow {
  id: number;
  designation: string;
  typeId: number;
  /** « Offre »: PSP, IDAR, FTTH… */
  type: string;
  /** « Forfait »: 49, 99, 20 Mega… */
  plan: string | null;
}

export interface ForfaitInput {
  designation: string;
  type: string;
  plan: string | null;
}

/** The list, by offer then forfait then designation. */
export async function listForfaits(db: Db): Promise<ForfaitRow[]> {
  return queryRows<ForfaitRow>(
    db,
    sql`select o.id, o.designation, t.id as "typeId", t.name as type, p.name as plan
        from ${offers} o
        join ${productTypes} t on t.id = o.product_type_id
        left join ${plans} p on p.id = o.plan_id
        order by t.sort_order, t.name, p.sort_order, p.name, o.designation`,
  );
}

/** Numeric forfaits ("49", "199") sort by value, the others after them in creation order. */
function planOrder(name: string, siblings: { sortOrder: number }[]): number {
  if (/^\d{1,5}$/.test(name)) return Number(name);
  return Math.max(100_000, ...siblings.map((p) => p.sortOrder)) + 10;
}

/**
 * The offer of that name (case, accents and extra spaces aside), created when
 * new. `ownId` is the offer of the line being edited: writing it differently
 * corrects its spelling, for every line.
 */
async function findOrCreateType(db: Db, name: string, ownId?: number): Promise<number> {
  const all = await db.select({ id: productTypes.id, name: productTypes.name, sortOrder: productTypes.sortOrder }).from(productTypes);
  const known = all.find((t) => normalizeLabel(t.name) === normalizeLabel(name));
  if (known) {
    if (known.id === ownId && known.name !== name) {
      await db.update(productTypes).set({ name, updatedAt: new Date() }).where(eq(productTypes.id, known.id));
    }
    return known.id;
  }
  const [created] = await db
    .insert(productTypes)
    .values({ name, sortOrder: Math.max(0, ...all.map((t) => t.sortOrder)) + 10 })
    .returning({ id: productTypes.id });
  return created.id;
}

/** Same as `findOrCreateType`, for a forfait of an offer. */
async function findOrCreatePlan(db: Db, productTypeId: number, name: string, ownId?: number | null): Promise<number> {
  const siblings = await db
    .select({ id: plans.id, name: plans.name, sortOrder: plans.sortOrder })
    .from(plans)
    .where(eq(plans.productTypeId, productTypeId));
  const known = siblings.find((p) => normalizeLabel(p.name) === normalizeLabel(name));
  if (known) {
    if (known.id === ownId && known.name !== name) {
      await db.update(plans).set({ name, updatedAt: new Date() }).where(eq(plans.id, known.id));
    }
    return known.id;
  }
  const [created] = await db
    .insert(plans)
    .values({ productTypeId, name, sortOrder: planOrder(name, siblings) })
    .returning({ id: plans.id });
  return created.id;
}

/** Offers and forfaits no line names any more. */
async function dropUnused(db: Db): Promise<void> {
  await db.execute(sql`delete from ${plans} p where not exists (select 1 from ${offers} o where o.plan_id = p.id)`);
  await db.execute(sql`delete from ${productTypes} t where not exists (select 1 from ${offers} o where o.product_type_id = t.id)`);
}

function clean(input: ForfaitInput) {
  const designation = cleanSpaces(input.designation);
  if (!designation) throw new UserError("La désignation est obligatoire.", "designation");
  const type = cleanSpaces(input.type);
  if (!type) throw new UserError("L'offre est obligatoire.", "type");
  return { designation, type, plan: cleanSpaces(input.plan ?? "") || null };
}

/** Creates (`id` null) or updates a line. Case, accents and extra spaces do not make another designation. */
export async function saveForfait(db: Db, id: number | null, input: ForfaitInput): Promise<number> {
  const { designation, type, plan } = clean(input);
  const key = offerKey(designation);
  return db.transaction(async (tx) => {
    const [same] = await tx
      .select({ designation: offers.designation })
      .from(offers)
      .where(and(eq(offers.key, key), id == null ? undefined : ne(offers.id, id)));
    if (same) throw new UserError(`La désignation « ${same.designation} » existe déjà.`, "designation");
    const [current] =
      id == null ? [] : await tx.select({ productTypeId: offers.productTypeId, planId: offers.planId }).from(offers).where(eq(offers.id, id));
    const productTypeId = await findOrCreateType(tx, type, current?.productTypeId);
    const planId = plan ? await findOrCreatePlan(tx, productTypeId, plan, current?.planId) : null;
    const values = { key, designation, productTypeId, planId };
    let saved = id;
    if (saved == null) {
      [{ id: saved }] = await tx.insert(offers).values(values).returning({ id: offers.id });
    } else {
      const updated = await tx
        .update(offers)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(offers.id, saved))
        .returning({ id: offers.id });
      if (updated.length === 0) throw new UserError("Forfait introuvable.");
    }
    await dropUnused(tx);
    return saved;
  });
}

export async function removeForfait(db: Db, id: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(offers).where(eq(offers.id, id));
    await dropUnused(tx);
  });
}

/**
 * Adds the lines whose designation is not in the list yet; of two lines with
 * the same designation, the first one counts. Returns how many were added.
 */
export async function addForfaits(db: Db, inputs: readonly ForfaitInput[]): Promise<number> {
  return db.transaction(async (tx) => {
    const known = new Set((await tx.select({ key: offers.key }).from(offers)).map((o) => o.key));
    let added = 0;
    for (const input of inputs) {
      const { designation, type, plan } = clean(input);
      const key = offerKey(designation);
      if (known.has(key)) continue;
      known.add(key);
      const productTypeId = await findOrCreateType(tx, type);
      const planId = plan ? await findOrCreatePlan(tx, productTypeId, plan) : null;
      await tx.insert(offers).values({ key, designation, productTypeId, planId });
      added++;
    }
    return added;
  });
}

export interface UnknownOffer {
  /** As printed in the report. */
  offer: string;
  orders: number;
  lastDay: string;
}

/**
 * Offers sold at the followed agencies that the list does not know: their
 * orders are counted nowhere until a line is added. Most frequent first.
 */
export async function listUnknownOffers(db: Db): Promise<UnknownOffer[]> {
  const rows = await queryRows<UnknownOffer>(
    db,
    sql`select o.offer, count(*)::int as orders, max(o.start_date)::text as "lastDay"
        from ${orders} o
        join ${agencies} a on a.id = o.agency_id and a.is_active
        where o.removed_at is null and o.offer is not null
        group by o.offer
        order by count(*) desc, o.offer`,
  );
  const known = new Set((await db.select({ key: offers.key }).from(offers)).map((o) => o.key));
  const unknown = new Map<string, UnknownOffer>();
  for (const row of rows) {
    const key = offerKey(row.offer);
    if (!key || known.has(key)) continue;
    const first = unknown.get(key);
    if (!first) {
      unknown.set(key, { ...row });
    } else {
      first.orders += row.orders;
      if (row.lastDay > first.lastDay) first.lastDay = row.lastDay;
    }
  }
  return [...unknown.values()].sort((a, b) => b.orders - a.orders || a.offer.localeCompare(b.offer, "fr"));
}
