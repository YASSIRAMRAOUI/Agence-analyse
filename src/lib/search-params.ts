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

/** Reads `?mois=YYYY-MM` as the first day of that month. */
export function monthParam(params: SearchParams, key = "mois"): string | undefined {
  const value = param(params, key);
  if (!value || !/^20\d{2}-\d{2}$/.test(value)) return undefined;
  const day = `${value}-01`;
  return isIsoDate(day) ? day : undefined;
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
}

/** Reads `?range=<preset>` or `?from=…&to=…`, falling back to `fallback`. */
export function resolveRange(params: SearchParams, anchor: string, fallback: RangePreset): ResolvedRange {
  const from = param(params, "from");
  const to = param(params, "to");
  if (isIsoDate(from) && isIsoDate(to)) {
    return { range: from <= to ? { from, to } : { from: to, to: from }, preset: null };
  }
  const requested = param(params, "range");
  const preset = RANGE_PRESETS.some((p) => p.key === requested) ? (requested as RangePreset) : fallback;
  return { range: presetRange(preset, anchor), preset };
}

/** Filters to change in the URL: a value replaces the current one, null or "" removes it. */
export type ParamChanges = Record<string, string | null | undefined>;

/** The current params with some of them replaced or removed. */
export function mergeParams(params: SearchParams, changes: ParamChanges): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v != null && !(key in changes)) next[key] = v;
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value != null && value !== "") next[key] = value;
  }
  return next;
}

/** "?a=1&b=2", or "?" without params (a link to the same page without filters). */
export function toQuery(params: Record<string, string>): string {
  return `?${new URLSearchParams(params).toString()}`;
}
