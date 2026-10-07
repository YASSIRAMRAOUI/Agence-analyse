import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Progress towards a target: blue fill on a lighter blue track (same ramp). */
export function TargetMeter({ value, target, className }: { value: number; target: number; className?: string }) {
  const ratio = target > 0 ? value / target : 0;
  return (
    <div className={cn("grid min-w-28 gap-1", className)} title={`${formatNumber(value)} / ${formatNumber(target)}`}>
      <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "color-mix(in oklch, var(--chart-1) 18%, transparent)" }}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(ratio, 1) * 100}%`, background: "var(--chart-1)" }} />
      </div>
      <span className="text-xs text-muted-foreground tabular">
        {formatNumber(value)} / {formatNumber(target)} · {Math.round(ratio * 100)} %
      </span>
    </div>
  );
}
