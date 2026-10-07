"use client";

import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateLong, formatMoney, formatNumber, formatWeekday, formatWeekdayLong } from "@/lib/format";
import { ChartCard } from "./chart-card";

export interface DailyOrdersPoint {
  day: string;
  covered: boolean;
  orders: number;
  acquisitions: number;
  migrations: number;
  others: number;
  amountCents: number;
}

/** Stack order, bottom to top. Colours follow the entity (fixed categorical slots). */
const SERIES = [
  { key: "acquisitions", label: "Acquisitions", color: "var(--chart-1)" },
  { key: "migrations", label: "Migrations", color: "var(--chart-2)" },
  { key: "others", label: "Autres types", color: "var(--chart-muted)" },
] as const;

type SeriesKey = (typeof SERIES)[number]["key"];

const config = Object.fromEntries(SERIES.map((s) => [s.key, { label: s.label, color: s.color }])) satisfies ChartConfig;

export function DailyOrdersChart({
  data,
  title,
  description,
  highlightDay,
}: {
  data: DailyOrdersPoint[];
  title: string;
  description?: React.ReactNode;
  /** Day whose total is labelled above its column. */
  highlightDay?: string;
}) {
  const series = SERIES.filter((s) => s.key !== "others" || data.some((d) => d.others > 0));
  const keys = series.map((s) => s.key);

  return (
    <ChartCard title={title} description={description} table={<DailyTable data={data} />}>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />
            {s.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-px w-3 bg-chart-axis" aria-hidden />
          Jour sans export : pas de données
        </span>
      </div>
      <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
        <BarChart data={data} margin={{ top: 18, right: 4, bottom: 0, left: -8 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={{ stroke: "var(--chart-axis)" }}
            tickMargin={8}
            minTickGap={18}
            tick={<DayTick data={data} />}
          />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.7 }} content={(props) => <DailyTooltip {...props} />} />
          {series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              stackId="orders"
              fill={s.color}
              maxBarSize={24}
              isAnimationActive={false}
              shape={(props: unknown) => <StackSegment {...(props as SegmentProps)} seriesKey={s.key} keys={keys} highlightDay={highlightDay} />}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}

interface SegmentProps {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  payload: DailyOrdersPoint;
}

/**
 * One stacked segment: 2px surface gap above the segment below it, 4px
 * rounded end on the top-most segment only, square at the baseline.
 */
function StackSegment({
  x,
  y,
  width,
  height,
  fill,
  payload,
  seriesKey,
  keys,
  highlightDay,
}: SegmentProps & { seriesKey: SeriesKey; keys: SeriesKey[]; highlightDay?: string }) {
  if (!height || height <= 0) return null;
  const index = keys.indexOf(seriesKey);
  const below = keys.slice(0, index).some((k) => payload[k] > 0);
  const isTop = !keys.slice(index + 1).some((k) => payload[k] > 0);
  const h = below ? Math.max(height - 2, 0) : height;
  const r = isTop ? Math.min(4, width / 2, h) : 0;
  const d = `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + h} Z`;
  return (
    <g>
      <path d={d} fill={fill} />
      {isTop && payload.day === highlightDay && (
        <text x={x + width / 2} y={y - 6} textAnchor="middle" className="fill-foreground text-xs font-medium">
          {formatNumber(payload.orders)}
        </text>
      )}
    </g>
  );
}

function DayTick({ x, y, payload, data }: { x?: number; y?: number; payload?: { value: string }; data: DailyOrdersPoint[] }) {
  if (x == null || y == null || !payload) return null;
  const covered = data.find((d) => d.day === payload.value)?.covered ?? false;
  return (
    <text x={x} y={y} dy={10} textAnchor="middle" fontSize={12} fill="var(--muted-foreground)" opacity={covered ? 1 : 0.55}>
      {formatWeekday(payload.value)}
    </text>
  );
}

function DailyTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload as DailyOrdersPoint;
  return (
    <div className="grid min-w-44 gap-1.5 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="font-medium">{formatDateLong(point.day)}</div>
      {!point.covered ? (
        <div className="text-muted-foreground">Aucun export importé pour ce jour.</div>
      ) : (
        <>
          {SERIES.filter((s) => s.key !== "others" || point.others > 0).map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} aria-hidden />
              <span className="font-semibold tabular">{formatNumber(point[s.key])}</span>
              <span className="text-muted-foreground">{s.label}</span>
            </div>
          ))}
          <div className="mt-0.5 flex justify-between gap-4 border-t pt-1.5">
            <span className="font-semibold tabular">{formatNumber(point.orders)} commandes</span>
            <span className="text-muted-foreground tabular">{formatMoney(point.amountCents, { round: true })}</span>
          </div>
        </>
      )}
    </div>
  );
}

function DailyTable({ data }: { data: DailyOrdersPoint[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Jour</TableHead>
          <TableHead className="text-right">Acquisitions</TableHead>
          <TableHead className="text-right">Migrations</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="text-right">Montant</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {[...data].reverse().map((d) => (
          <TableRow key={d.day}>
            <TableCell>{formatWeekdayLong(d.day)}</TableCell>
            {d.covered ? (
              <>
                <TableCell className="text-right tabular">{formatNumber(d.acquisitions)}</TableCell>
                <TableCell className="text-right tabular">{formatNumber(d.migrations)}</TableCell>
                <TableCell className="text-right font-medium tabular">{formatNumber(d.orders)}</TableCell>
                <TableCell className="text-right tabular">{formatMoney(d.amountCents)}</TableCell>
              </>
            ) : (
              <TableCell colSpan={4} className="text-right text-muted-foreground">
                Pas de données
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
