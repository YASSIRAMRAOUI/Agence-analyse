/**
 * Reading of a projected achievement rate ("TRO prévu"), with the thresholds
 * of the Excel follow-up: 100 % and more, 80 %, 60 %, below.
 */
export type PaceStatus = "good" | "warning" | "serious" | "critical";

export const PACE_LABELS: Record<PaceStatus, string> = {
  good: "Objectif tenu",
  warning: "Proche de l'objectif",
  serious: "En retard",
  critical: "Très en retard",
};

/** The same statuses in an Excel file: the app's colour (darker where it is too light to read) on a tint of it. */
export const PACE_EXCEL_COLORS: Record<PaceStatus, { color: string; fill: string }> = {
  good: { color: "#0CA30C", fill: "#E2F5E2" },
  warning: { color: "#B97F07", fill: "#FEF3D5" },
  serious: { color: "#D9622F", fill: "#FCE9E1" },
  critical: { color: "#D03B3B", fill: "#F8E0E0" },
};

export function paceStatus(projectedRate: number | null): PaceStatus | null {
  if (projectedRate == null) return null;
  if (projectedRate >= 1) return "good";
  if (projectedRate >= 0.8) return "warning";
  return projectedRate >= 0.6 ? "serious" : "critical";
}
