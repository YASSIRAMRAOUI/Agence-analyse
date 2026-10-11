/**
 * Counting rule of an indicator: which orders of the daily report count
 * towards it. A rule mirrors the filters of the pivot tables of the Excel
 * follow-up (product type, type of order, type of migration, plan).
 */
import { z } from "zod";
import { normalizeLabel } from "@/lib/text";

/** How the report writes "not a migration" in "Type de migration". */
export const NO_MIGRATION = "-";

export interface IndicatorRule {
  /** Product families counted (at least one). */
  productTypeIds: number[];
  /** Keeps only, or leaves out, some plans of those families. */
  plans?: { mode: "include" | "exclude"; ids: number[] } | null;
  /** "Type de la commande" values counted; every type when absent. */
  orderTypes?: string[] | null;
  /** "Type de migration" values kept or left out ("-" = not a migration); every value when absent. */
  migrationTypes?: { mode: "include" | "exclude"; values: string[] } | null;
}

const mode = z.enum(["include", "exclude"]);

export const indicatorRuleSchema = z.object({
  productTypeIds: z.array(z.number().int().positive()).min(1, "Choisissez au moins un type de forfait.").max(50),
  plans: z.object({ mode, ids: z.array(z.number().int().positive()).max(200) }).nullish(),
  orderTypes: z.array(z.string().trim().min(1).max(100)).max(20).nullish(),
  migrationTypes: z.object({ mode, values: z.array(z.string().trim().min(1).max(200)).max(50) }).nullish(),
}) satisfies z.ZodType<IndicatorRule>;

/** The part of an order a rule looks at. */
export interface RuleSubject {
  productTypeId: number | null;
  planId: number | null;
  orderType: string | null;
  migrationType: string | null;
}

/** Turns a rule into a predicate (labels compared without case, accents or extra spaces). */
export function compileRule(rule: IndicatorRule): (subject: RuleSubject) => boolean {
  const types = new Set(rule.productTypeIds);
  const planIds = rule.plans && rule.plans.ids.length > 0 ? new Set(rule.plans.ids) : null;
  const planInclude = rule.plans?.mode === "include";
  const orderTypes = rule.orderTypes && rule.orderTypes.length > 0 ? new Set(rule.orderTypes.map(normalizeLabel)) : null;
  const migrations =
    rule.migrationTypes && (rule.migrationTypes.values.length > 0 || rule.migrationTypes.mode === "include")
      ? new Set(rule.migrationTypes.values.map(normalizeLabel))
      : null;
  const migrationInclude = rule.migrationTypes?.mode === "include";

  return (subject) => {
    if (subject.productTypeId == null || !types.has(subject.productTypeId)) return false;
    if (planIds) {
      const listed = subject.planId != null && planIds.has(subject.planId);
      if (listed !== planInclude) return false;
    }
    if (orderTypes && !orderTypes.has(normalizeLabel(subject.orderType ?? ""))) return false;
    if (migrations) {
      const listed = migrations.has(normalizeLabel(subject.migrationType || NO_MIGRATION));
      if (listed !== migrationInclude) return false;
    }
    return true;
  };
}

/**
 * Migrations that are not sales: the Excel follow-up leaves them out of every
 * count (moves between postpaid plans, back to prepaid, downgrades).
 */
export const NON_SALE_MIGRATIONS: readonly string[] = [
  "Migration Postpayé Postpayé",
  "Migration Postpayé Prépayé",
  "Migration Postpayée-Prépayée suite refus portabilité",
  "Migration FTTH Vers ADSL",
  "Migration idar 5G vers idar 4G",
];

const NON_SALE_KEYS = new Set(NON_SALE_MIGRATIONS.map(normalizeLabel));

/** True for an acquisition or a migration that counts as a sale of the new offer. */
export function isSale(migrationType: string | null): boolean {
  return !NON_SALE_KEYS.has(normalizeLabel(migrationType || NO_MIGRATION));
}
