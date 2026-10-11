import { cn } from "@/lib/utils";
import type { Slot } from "../view";

/** Which colour is which series: a swatch and the name, in the order of the series. */
export function SeriesLegend({ series, className }: { series: Slot[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {series.map((s) => (
        <li key={s.key} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} aria-hidden />
          {s.name}
        </li>
      ))}
    </ul>
  );
}
