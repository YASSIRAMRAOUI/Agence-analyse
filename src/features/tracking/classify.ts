/**
 * Classification of an order's offer into a product family and a plan,
 * through the "désignations" table. Like the Excel follow-up, only the
 * report's « Offre » column is looked at (the offer the order is for);
 * « Offre Souscription » is the customer's previous offer on migrations.
 */
import { normalizeLabel } from "@/lib/text";

export interface OfferMapping {
  /** `offerKey(designation)` */
  key: string;
  productTypeId: number;
  planId: number | null;
}

export interface OfferClass {
  productTypeId: number;
  planId: number | null;
}

/** Key under which a designation is stored and matched (no case, accents or extra spaces). */
export function offerKey(designation: string): string {
  return normalizeLabel(designation);
}

export type OfferClassifier = (offer: string | null) => OfferClass | null;

export function buildOfferClassifier(mappings: readonly OfferMapping[]): OfferClassifier {
  const byKey = new Map(mappings.map((m) => [m.key, { productTypeId: m.productTypeId, planId: m.planId }]));
  const cache = new Map<string, OfferClass | null>();
  return (offer) => {
    if (!offer) return null;
    let found = cache.get(offer);
    if (found === undefined) {
      found = byKey.get(offerKey(offer)) ?? null;
      cache.set(offer, found);
    }
    return found;
  };
}
