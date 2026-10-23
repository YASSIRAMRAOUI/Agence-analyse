/**
 * How the sales of the daily report are counted for each objective column of
 * the monthly file. Offers and forfaits are named as in the Forfaits tab and
 * found by name when the month is computed. An objective whose offer or
 * forfait is no longer in the list is not counted, and the dashboard says so.
 *
 * A sale is the same everywhere in the app (see `isSale`): any order of a
 * known forfait, except the migrations that are not sales.
 */
import type { IndicatorDef } from "@/features/tracking/compute";
import { NON_SALE_MIGRATIONS, type IndicatorRule } from "@/features/tracking/rules";
import { looseKey } from "@/lib/text";

interface IndicatorDefault {
  name: string;
  /** Headers of the monthly file this definition applies to. */
  columns: string[];
  /** Offers counted, by name. */
  types: string[];
  /** Keeps only, or leaves out, some forfaits of those offers. */
  plans?: { mode: "include" | "exclude"; names: string[] };
  /** Counts these migrations only, instead of every sale. */
  onlyMigrations?: string[];
  /** Shown first; the others are details of a main one or side objectives. */
  isMain: boolean;
  /** Part of the « HOME » total. */
  inHome: boolean;
}

const INDICATOR_DEFAULTS: IndicatorDefault[] = [
  { name: "PSP", columns: ["PSP V", "PSP"], types: ["PSP"], isMain: true, inHome: false },
  {
    name: "FLEXI",
    columns: ["Objectif FLEXI", "FLEXI"],
    types: ["PSP"],
    plans: { mode: "include", names: ["49"] },
    isMain: false,
    inHome: false,
  },
  {
    name: "Hors FLEXI",
    columns: ["Objectif Hors FLEXI", "Hors FLEXI"],
    types: ["PSP"],
    plans: { mode: "exclude", names: ["49"] },
    isMain: false,
    inHome: false,
  },
  { name: "I-DAR", columns: ["I-DAR", "IDAR"], types: ["IDAR"], isMain: true, inHome: true },
  { name: "I-BOX 5G", columns: ["I-BOX 5G", "5G"], types: ["5G"], isMain: true, inHome: true },
  { name: "FTTH", columns: ["FTTH", "FO"], types: ["FTTH"], isMain: true, inHome: true },
  { name: "ADSL", columns: ["ADSL raccordé", "ADSL"], types: ["ADSL"], isMain: true, inHome: true },
  {
    name: "Migration inter-home",
    columns: ["Migration", "Migration inter-home"],
    types: ["ADSL", "FTTH"],
    onlyMigrations: ["Migration ADSL Vers FTTH", "Migration Idar vers ADSL", "Migration Idar vers FTTH"],
    isMain: false,
    inHome: false,
  },
  {
    name: "VACAY",
    columns: ["VACAY"],
    types: ["Prépayé"],
    plans: { mode: "include", names: ["Vacay-wifi by inwi"] },
    isMain: false,
    inHome: false,
  },
];

function defaultFor(label: string): IndicatorDefault | undefined {
  const key = looseKey(label);
  return INDICATOR_DEFAULTS.find((d) => looseKey(d.name) === key || d.columns.some((c) => looseKey(c) === key));
}

/** Name under which a column of the monthly file is followed: "PSP V" → "PSP". */
export function indicatorName(column: string): string {
  return defaultFor(column)?.name ?? column;
}

/** Position of a new indicator: the known ones in their usual order, the others after, in file order. */
export function indicatorOrder(name: string, position: number): number {
  const known = INDICATOR_DEFAULTS.findIndex((d) => d.name === defaultFor(name)?.name);
  return known >= 0 ? (known + 1) * 10 : 500 + position;
}

/**
 * The stored indicators with their counting rule. A column the app does not
 * know counts the sales of the offer of the same name, when there is one;
 * otherwise it only carries objectives.
 */
export function indicatorDefs(
  indicators: readonly { id: number; name: string; sortOrder: number }[],
  types: readonly { id: number; name: string }[],
  plans: readonly { id: number; productTypeId: number; name: string }[],
): IndicatorDef[] {
  return indicators.map((indicator) => {
    const known = defaultFor(indicator.name);
    // The offer may also be named like the objective itself or like its header in the file ("I-BOX 5G" for "5G").
    const rule = buildRule(known ? { ...known, types: [...known.types, known.name, ...known.columns] } : { types: [indicator.name] }, types, plans);
    return {
      id: indicator.id,
      name: indicator.name,
      rule,
      derivedFromId: null,
      derivedPercent: null,
      // A column the app does not know is shown when it counts something.
      isMain: known ? known.isMain : rule != null,
      inHome: known?.inHome ?? false,
      sortOrder: indicator.sortOrder,
    };
  });
}

function buildRule(
  definition: Pick<IndicatorDefault, "types" | "plans" | "onlyMigrations">,
  types: readonly { id: number; name: string }[],
  plans: readonly { id: number; productTypeId: number; name: string }[],
): IndicatorRule | null {
  const wantedTypes = new Set(definition.types.map(looseKey));
  const productTypeIds = types.filter((t) => wantedTypes.has(looseKey(t.name))).map((t) => t.id);
  if (productTypeIds.length === 0) return null;
  const rule: IndicatorRule = {
    productTypeIds,
    migrationTypes: definition.onlyMigrations
      ? { mode: "include", values: definition.onlyMigrations }
      : { mode: "exclude", values: [...NON_SALE_MIGRATIONS] },
  };
  if (definition.plans) {
    const wantedPlans = new Set(definition.plans.names.map(looseKey));
    const ids = plans.filter((p) => productTypeIds.includes(p.productTypeId) && wantedPlans.has(looseKey(p.name))).map((p) => p.id);
    // Without the forfait it is defined by, the rule would count every sale of the offer: count nothing instead.
    if (ids.length === 0) return null;
    rule.plans = { mode: definition.plans.mode, ids };
  }
  return rule;
}
