/**
 * The user's agencies ("mes agences"): the points of sale they follow. Every
 * analysis is restricted to them. Reports mention every agency of the
 * distributor; those stay in the database, unfollowed, until the user adds
 * them here by their code.
 */
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { agencies, objectives, orders, sellers } from "@/db/schema";
import { UserError } from "@/lib/form-state";
import { cleanSpaces } from "@/lib/text";

export interface AgencyInput {
  /** « Code POS »: how report rows find the agency. */
  code: string | null;
  name: string;
}

/** Codes are written as reports print them: upper case, without spaces. */
export function agencyCode(value: string | null): string | null {
  return value?.replace(/\s+/g, "").toUpperCase() || null;
}

/**
 * Adds (`id` null) or updates one of the user's agencies. A code that a report
 * already brought designates that agency: adding it follows it instead of
 * creating a second one, and correcting an agency to it moves the agency's
 * users there.
 */
export async function saveAgency(db: Db, id: number | null, input: AgencyInput): Promise<number> {
  const name = cleanSpaces(input.name);
  if (!name) throw new UserError("Le nom est obligatoire.", "name");
  const code = agencyCode(input.code);
  // Reports find an agency by its code: without it the agency would never receive an order.
  if (!code) throw new UserError("Le code POS est obligatoire.", "code");

  return db.transaction(async (tx) => {
    const [sameCode] = await tx
      .select({ id: agencies.id, name: agencies.name, isActive: agencies.isActive })
      .from(agencies)
      .where(and(sql`upper(${agencies.code}) = ${code}`, id == null ? undefined : ne(agencies.id, id)));
    if (sameCode?.isActive) throw new UserError(`L'agence « ${sameCode.name} » porte déjà ce code.`, "code");

    if (sameCode) {
      await tx.update(agencies).set({ name, isActive: true, updatedAt: new Date() }).where(eq(agencies.id, sameCode.id));
      if (id == null) return sameCode.id;
      // The agency being corrected had a wrong code so far: the report's agency takes its place.
      const [edited] = await tx.select({ id: agencies.id }).from(agencies).where(eq(agencies.id, id));
      if (!edited) throw new UserError("Agence introuvable.");
      await tx.update(sellers).set({ agencyId: sameCode.id, updatedAt: new Date() }).where(eq(sellers.agencyId, id));
      await tx.update(objectives).set({ agencyId: sameCode.id, updatedAt: new Date() }).where(eq(objectives.agencyId, id));
      await unfollow(tx, id);
      return sameCode.id;
    }
    if (id == null) {
      const [created] = await tx.insert(agencies).values({ code, name, label: name, isActive: true }).returning({ id: agencies.id });
      return created.id;
    }
    const updated = await tx
      .update(agencies)
      .set({ code, name, updatedAt: new Date() })
      .where(eq(agencies.id, id))
      .returning({ id: agencies.id });
    if (updated.length === 0) throw new UserError("Agence introuvable.");
    return id;
  });
}

/** Stops following an agency: deleted when no order names it, kept (unfollowed) for its history otherwise. */
async function unfollow(db: Db, id: number): Promise<"deleted" | "unfollowed"> {
  const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.agencyId, id)).limit(1);
  if (!order) {
    await db.delete(agencies).where(eq(agencies.id, id));
    return "deleted";
  }
  await db.update(agencies).set({ isActive: false, updatedAt: new Date() }).where(eq(agencies.id, id));
  return "unfollowed";
}

/**
 * Removes an agency from the user's agencies. With orders it is only
 * unfollowed (its history stays in the database); without, it is deleted.
 * Its users stay, without agency.
 */
export async function removeAgency(db: Db, id: number): Promise<"deleted" | "unfollowed"> {
  return db.transaction(async (tx) => {
    await tx.update(sellers).set({ agencyId: null, updatedAt: new Date() }).where(eq(sellers.agencyId, id));
    return unfollow(tx, id);
  });
}
