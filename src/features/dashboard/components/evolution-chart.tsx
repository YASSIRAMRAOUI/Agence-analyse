"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
  type TooltipContentProps,
  type XAxisTickContentProps,
} from "recharts";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Granularity } from "@/features/sales/pivot";
import { formatNumber } from "@/lib/format";
import { axisTicks, type Evolution, type EvolutionPoint, type Slot } from "../view";
import { SeriesLegend } from "./series-legend";

/** Column totals are written above the columns only while they are few enough to stay readable. */
const MAX_LABELLED_COLUMNS = 10;

/** Sales per day or per week, stacked by agency. A day without report shows no column and a dimmed tick. */
export function EvolutionChart({ data }: { data: Evolution }) {
  const [granularity, setGranularity] = useState<Granularity>("day");
  const points = data[granularity];
  const byKey = new Map(points.map((p) => [p.key, p]));
  const config = Object.fromEntries(data.series.map((s) => [s.key, { label: s.name, color: s.color }])) satisfies ChartConfig;
  const labelled = points.length <= MAX_LABELLED_COLUMNS;
  const ticks = axisTicks(Math.max(0, ...points.map((p) => p.total)));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Évolution</CardTitle>
        <CardAction>
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={granularity}
            onValueChange={(value) => value && setGranularity(value as Granularity)}
            aria-label="Regroupement"
          >
            <ToggleGroupItem value="day">Jour</ToggleGroupItem>
            <ToggleGroupItem value="week">Semaine</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3">
        {data.series.length > 1 && <SeriesLegend series={data.series} />}
        <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
          <BarChart data={points} margin={{ top: 18, right: 4, bottom: 0, left: -8 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            {/* The room a tick needs is measured on the formatter's text, not on what `tick` draws. */}
            <XAxis
              dataKey="key"
              tickLine={false}
              axisLine={{ stroke: "var(--chart-axis)" }}
              tickMargin={8}
              minTickGap={6}
              tickFormatter={(key: string) => byKey.get(key)?.tick ?? ""}
              tick={(props: XAxisTickContentProps) => <BucketTick {...props} point={byKey.get(String(props.payload.value))} />}
            />
            <YAxis
              ticks={ticks}
              domain={[0, ticks.at(-1) ?? 1]}
              tickLine={false}
              axisLine={false}
              width={40}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
            />
            <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.7 }} content={(props) => <PointTooltip {...props} series={data.series} />} />
            {data.series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={(point: EvolutionPoint) => point.values[i]}
                name={s.name}
                stackId="sales"
                fill={s.color}
                maxBarSize={24}
                isAnimationActive={false}
                shape={(props: BarShapeProps) => <StackSegment {...props} series={i} labelled={labelled} />}
              />
            ))}
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

/**
 * One segment of a column: a 2px gap of the card's surface above the segment
 * below it, a rounded end on the top-most segment only, square at the baseline.
 */
function StackSegment({ x, y, width, height, fill, payload, series, labelled }: BarShapeProps & { series: number; labelled: boolean }) {
  if (!height || height <= 0) return null;
  const point = payload as EvolutionPoint;
  const below = point.values.slice(0, series).some((v) => v > 0);
  const isTop = !point.values.slice(series + 1).some((v) => v > 0);
  const h = below ? Math.max(height - 2, 0) : height;
  const r = isTop ? Math.min(4, width / 2, h) : 0;
  const d = `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + h} Z`;
  return (
    <g>
      <path d={d} fill={fill} />
      {isTop && labelled && (
        <text x={x + width / 2} y={y - 6} textAnchor="middle" className="fill-foreground text-xs font-medium">
          {formatNumber(point.total)}
        </text>
      )}
    </g>
  );
}

function BucketTick({ x, y, point }: XAxisTickContentProps & { point: EvolutionPoint | undefined }) {
  if (!point) return null;
  return (
    <text x={x} y={y} dy={10} textAnchor="middle" fontSize={12} fill="var(--muted-foreground)" opacity={point.covered ? 1 : 0.45}>
      {point.tick}
    </text>
  );
}

function PointTooltip({ active, payload, series }: TooltipContentProps & { series: Slot[] }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload as EvolutionPoint;
  return (
    <div className="grid min-w-40 gap-1.5 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="font-medium">{point.title}</div>
      {!point.covered ? (
        <div className="text-muted-foreground">Pas de rapport</div>
      ) : (
        <>
          {series.map((s, i) => (
            <div key={s.key} className="flex items-center gap-2">
              <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
              <span className="min-w-5 text-right font-semibold tabular">{formatNumber(point.values[i])}</span>
              <span className="text-muted-foreground">{s.name}</span>
            </div>
          ))}
          <div className="mt-0.5 flex items-center gap-2 border-t pt-1.5">
            <span className="w-3 shrink-0" aria-hidden />
            <span className="min-w-5 text-right font-semibold tabular">{formatNumber(point.total)}</span>
            <span>Total</span>
          </div>
        </>
      )}
    </div>
  );
}
