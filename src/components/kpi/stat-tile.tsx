import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Stat tile: a label, its figure, and an optional line that qualifies it (a date, a unit). */
export function StatTile({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card size="sm" className={cn("gap-2 px-4", className)}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="min-w-0">
        {/* Proportional figures: tabular digits look loose at this size. */}
        <div className="text-2xl font-semibold tracking-tight">{value}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </div>
    </Card>
  );
}
