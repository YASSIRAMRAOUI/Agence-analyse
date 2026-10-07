import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Signed change against a named reference. Colour follows direction × whether
 * up is good, and an arrow always accompanies it (never colour alone).
 */
export function Delta({
  change,
  reference,
  upIsGood = true,
  className,
}: {
  /** Relative change (0.12 = +12 %); null when there is nothing to compare with. */
  change: number | null;
  /** What the change is measured against, e.g. "vs veille". */
  reference: string;
  upIsGood?: boolean;
  className?: string;
}) {
  if (change == null) {
    return <span className={cn("text-xs text-muted-foreground", className)}>— {reference}</span>;
  }
  const rounded = Math.round(change * 100);
  const direction = rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
  const good = direction === "flat" ? null : (direction === "up") === upIsGood;
  const Icon = direction === "up" ? ArrowUpRight : direction === "down" ? ArrowDownRight : ArrowRight;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", className)}>
      <span
        className={cn(
          "inline-flex items-center gap-0.5 font-medium",
          good === true && "text-delta-up",
          good === false && "text-delta-down",
          good === null && "text-muted-foreground",
        )}
      >
        <Icon className="size-3.5" aria-hidden />
        {formatPercent(change, true)}
      </span>
      <span className="text-muted-foreground">{reference}</span>
    </span>
  );
}
