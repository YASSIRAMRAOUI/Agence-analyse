import { formatDecimal, formatNumber, formatPercent } from "@/lib/format";

/** Figures of the follow-up as shown in tables: "—" when there is nothing to show. */
export const DASH = "—";

/** A count that may be fractional (objectives split by a percentage, landings). */
export function formatCount(value: number | null | undefined): string {
  return value == null ? DASH : formatDecimal(value);
}

export function formatRate(value: number | null | undefined): string {
  return value == null ? DASH : formatPercent(value);
}

/** Sales needed per remaining day; an objective already reached needs none. */
export function formatDailyRequired(value: number | null | undefined): string {
  if (value == null) return DASH;
  return value <= 0 ? "Atteint" : formatDecimal(value);
}

export function formatRealised(realised: number, objective: number | null): string {
  return objective == null ? formatNumber(realised) : `${formatNumber(realised)} / ${formatDecimal(objective)}`;
}
