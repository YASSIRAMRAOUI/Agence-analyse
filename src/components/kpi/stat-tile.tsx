import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Stat tile: label · value · optional deltas · optional trend. */
export function StatTile({
  label,
  value,
  hint,
  deltas,
  trend,
  icon,
  hero = false,
  className,
}: {
  label: string;
  value: React.ReactNode;
  /** Secondary line under the value (e.g. a split or a unit). */
  hint?: React.ReactNode;
  deltas?: React.ReactNode;
  trend?: React.ReactNode;
  icon?: React.ReactNode;
  /** The one figure the view leads with. */
  hero?: boolean;
  className?: string;
}) {
  return (
    <Card size="sm" className={cn("gap-2 px-4", hero && "gap-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{label}</span>
        {icon}
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className={cn("font-semibold tracking-tight", hero ? "text-5xl" : "text-2xl")}>{value}</div>
          {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
        </div>
        {trend}
      </div>
      {deltas && <div className="flex flex-col gap-0.5">{deltas}</div>}
    </Card>
  );
}
