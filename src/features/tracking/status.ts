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

export function paceStatus(projectedRate: number | null): PaceStatus | null {
  if (projectedRate == null) return null;
  if (projectedRate >= 1) return "good";
  if (projectedRate >= 0.8) return "warning";
  return projectedRate >= 0.6 ? "serious" : "critical";
}
