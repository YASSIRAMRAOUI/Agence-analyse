import { addDays, addMonths, endOfMonth, isIsoDate, startOfMonth, type DateRange } from "./dates";

export type SearchParams = Record<string, string | string[] | undefined>;

export function param(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export function intParam(params: SearchParams, key: string): number | undefined {
  const value = Number(param(params, key));
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

export const RANGE_PRESETS = [
  { key: "day", label: "Dernier jour" },
  { key: "7d", label: "7 jours" },
  { key: "30d", label: "30 jours" },
  { key: "month", label: "Mois en cours" },
  { key: "prev-month", label: "Mois précédent" },
] as const;

export type RangePreset = (typeof RANGE_PRESETS)[number]["key"];

/** Presets are relative to the most recent day with data (`anchor`), not to the calendar. */
export function presetRange(preset: RangePreset, anchor: string): DateRange {
  switch (preset) {
    case "day":
      return { from: anchor, to: anchor };
    case "7d":
      return { from: addDays(anchor, -6), to: anchor };
    case "30d":
      return { from: addDays(anchor, -29), to: anchor };
    case "month":
      return { from: startOfMonth(anchor), to: anchor };
    case "prev-month": {
      const day = addMonths(anchor, -1);
      return { from: startOfMonth(day), to: endOfMonth(day) };
    }
  }
}

export interface ResolvedRange {
  range: DateRange;
  /** Preset in use, or null for a custom range. */
  preset: RangePreset | null;
  anchor: string;
}

/** Reads `?range=<preset>` or `?from=…&to=…`, falling back to `fallback`. */
export function resolveRange(params: SearchParams, anchor: string, fallback: RangePreset): ResolvedRange {
  const from = param(params, "from");
  const to = param(params, "to");
  if (isIsoDate(from) && isIsoDate(to)) {
    return { range: from <= to ? { from, to } : { from: to, to: from }, preset: null, anchor };
  }
  const requested = param(params, "range");
  const preset = RANGE_PRESETS.some((p) => p.key === requested) ? (requested as RangePreset) : fallback;
  return { range: presetRange(preset, anchor), preset, anchor };
}

/** Builds a query string from the current params with some keys replaced or removed. */
export function withParams(params: SearchParams, changes: Record<string, string | null | undefined>): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v != null && !(key in changes)) next.set(key, v);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value != null && value !== "") next.set(key, value);
  }
  const query = next.toString();
  return query ? `?${query}` : "?";
}

/** Query string that reproduces a period on another page ("?range=month", "?from=…&to=…"). */
export function rangeQuery({ range, preset }: Pick<ResolvedRange, "range" | "preset">): string {
  return preset ? `?range=${preset}` : `?from=${range.from}&to=${range.to}`;
}
