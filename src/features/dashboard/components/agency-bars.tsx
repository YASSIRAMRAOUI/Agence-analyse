import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/format";
import type { AgencyBars } from "../view";
import { SeriesLegend } from "./series-legend";

/** Width of a bar for its share of the longest one, leaving room for the total written after its end. */
const barWidth = (share: number) => `calc((100% - 3rem) * ${share})`;

/**
 * Sales of each agency, best first: one horizontal bar split by offer, its
 * total at the bar's end. Segments are separated by a 2px gap of the card's
 * surface; only the end of the bar is rounded.
 */
export function AgencyBarsCard({ data, showLegend }: { data: AgencyBars; showLegend: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Par agence</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        {showLegend && data.legend.length > 0 && <SeriesLegend series={data.legend} />}
        <ul className="grid gap-3">
          {data.bars.map((bar) => (
            <li key={bar.key} className="grid gap-1 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:items-center sm:gap-3">
              <span className="truncate text-sm" title={bar.name}>
                {bar.name}
              </span>
              <div className="flex items-center gap-2">
                {bar.total > 0 && (
                  <div className="flex h-3 min-w-1 gap-0.5" style={{ width: barWidth(bar.total / data.max) }}>
                    {bar.segments.map((segment) => {
                      const slot = data.series[segment.slot];
                      return (
                        <div
                          key={slot.key}
                          className="min-w-px transition-opacity last:rounded-r-[4px] hover:opacity-80"
                          // Without legend (one offer selected) a categorical colour would explain nothing.
                          style={{ flex: `${segment.value} 1 0%`, background: showLegend ? slot.color : "var(--chart-muted)" }}
                          title={`${slot.name} : ${formatNumber(segment.value)}`}
                        />
                      );
                    })}
                  </div>
                )}
                <span className="shrink-0 text-xs font-medium tabular">{formatNumber(bar.total)}</span>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
