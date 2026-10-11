import { CircleAlert, CircleCheck, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DASH } from "../display";
import { PACE_LABELS, paceStatus, type PaceStatus } from "../status";

const ICONS: Record<PaceStatus, LucideIcon> = {
  good: CircleCheck,
  warning: CircleAlert,
  serious: TriangleAlert,
  critical: OctagonAlert,
};

const COLORS: Record<PaceStatus, string> = {
  good: "text-status-good",
  warning: "text-status-warning",
  serious: "text-status-serious",
  critical: "text-status-critical",
};

/** Projected achievement rate with its status: an icon and the figure, never colour alone. */
export function PaceRate({ rate, showLabel = false, className }: { rate: number | null; showLabel?: boolean; className?: string }) {
  const status = paceStatus(rate);
  if (rate == null || !status) return <span className={cn("text-muted-foreground", className)}>{DASH}</span>;
  const Icon = ICONS[status];
  return (
    <span className={cn("inline-flex items-center gap-1 tabular", className)} title={PACE_LABELS[status]}>
      <Icon className={cn("size-3.5 shrink-0", COLORS[status])} aria-hidden />
      <span className="font-medium">{formatPercent(rate)}</span>
      {showLabel ? <span className="text-muted-foreground">{PACE_LABELS[status]}</span> : <span className="sr-only">{PACE_LABELS[status]}</span>}
    </span>
  );
}

/**
 * Progress towards an objective: the fill is the share achieved, the tick is
 * the share of the month's working days already worked (where the fill should be).
 */
export function PaceMeter({ rate, elapsed, className }: { rate: number | null; elapsed: number; className?: string }) {
  return (
    <div
      className={cn("relative h-2 rounded-full", className)}
      style={{ background: "color-mix(in oklch, var(--chart-1) 16%, transparent)" }}
      role="img"
      aria-label={
        rate == null
          ? "Pas d'objectif"
          : `${formatPercent(rate)} de l'objectif atteint pour ${formatPercent(elapsed)} du temps écoulé`
      }
    >
      {rate != null && (
        <div className="h-full rounded-full" style={{ width: `${Math.min(Math.max(rate, 0), 1) * 100}%`, background: "var(--chart-1)" }} />
      )}
      <div
        className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-foreground/75"
        style={{ left: `${Math.min(Math.max(elapsed, 0), 1) * 100}%` }}
        aria-hidden
      />
    </div>
  );
}
