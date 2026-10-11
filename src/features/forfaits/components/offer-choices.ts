import type { ForfaitRow } from "../service";

/** An offer of the list with its forfaits: what the form suggests and the table filters on. */
export interface OfferChoice {
  id: number;
  name: string;
  plans: string[];
}

/** The offers named by the list, in the list's order. */
export function offerChoices(rows: readonly ForfaitRow[]): OfferChoice[] {
  const byId = new Map<number, OfferChoice>();
  for (const row of rows) {
    let choice = byId.get(row.typeId);
    if (!choice) {
      choice = { id: row.typeId, name: row.type, plans: [] };
      byId.set(row.typeId, choice);
    }
    if (row.plan && !choice.plans.includes(row.plan)) choice.plans.push(row.plan);
  }
  return [...byId.values()];
}
