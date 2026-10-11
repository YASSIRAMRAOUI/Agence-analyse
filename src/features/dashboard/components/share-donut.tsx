"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/crud/fields";
import { ExcelButton } from "@/components/excel-button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ExcelRow } from "@/lib/excel";
import { formatNumber, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ALL_AGENCIES, type ShareScope, type Shares, type Slot } from "../view";

/**
 * What was sold, by forfait: a donut for all the agencies or for the one
 * chosen, and under it every forfait with its désignations and their exact
 * figures. A forfait keeps its colour whichever agency is looked at.
 */
export function ShareDonut({
  shares,
  rows,
  month,
  className,
}: {
  shares: Shares;
  /** Every désignation sold in each agency, for the Excel file. */
  rows: ExcelRow[];
  /** First day of the month shown, for the name of the exported file. */
  month: string;
  /** Given a fixed height (beside the detail table), the card keeps it and its list scrolls. */
  className?: string;
}) {
  const [chosen, setChosen] = useState(ALL_AGENCIES);
  // An agency that is no longer in the list (removed since) falls back to all of them.
  const scope = shares.scopes.find((s) => s.key === chosen) ?? shares.scopes[0];

  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader>
        <CardTitle>Répartition par forfait</CardTitle>
        <CardAction>
          <ExcelButton
            fileName={`repartition-${month.slice(0, 7)}`}
            label="la répartition par désignation"
            sheet={() => ({ name: "Répartition", rows })}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4">
        <NativeSelect value={scope.key} onChange={(e) => setChosen(e.target.value)} aria-label="Agence" className="w-full shrink-0 sm:w-56">
          {shares.scopes.map((s) => (
            <option key={s.key} value={s.key}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
        {/* The ring beside its figures; under each other on a phone. */}
        <div className="flex min-h-0 flex-1 flex-col items-center gap-4 sm:flex-row sm:items-start">
          <Donut scope={scope} series={shares.series} />
          <Figures scope={scope} series={shares.series} />
        </div>
      </CardContent>
    </Card>
  );
}

/** Every forfait sold, most sold first, each with its désignations: the exact figures of the donut. */
function Figures({ scope, series }: { scope: ShareScope; series: Slot[] }) {
  if (scope.total === 0) return <p className="text-sm text-muted-foreground sm:self-center">Aucune vente</p>;
  return (
    // As tall as the card allows where the card has a height; a fixed room otherwise.
    <ul className="flex max-h-[22rem] min-h-0 w-full min-w-0 flex-col gap-3 overflow-y-auto pr-1 text-sm sm:flex-1 xl:max-h-full xl:self-stretch">
      {scope.groups.map((group) => (
        <li key={group.key} className="grid shrink-0 gap-1">
          <div className="flex items-baseline gap-2 font-medium">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: series[group.slot].color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate" title={group.name}>
              {group.name}
            </span>
            <span className="shrink-0 text-xs font-normal text-muted-foreground tabular">{formatPercent(group.value / scope.total)}</span>
            <span className="w-10 shrink-0 text-right tabular">{formatNumber(group.value)}</span>
          </div>
          <ul className="grid gap-0.5 pl-[1.125rem] text-xs text-muted-foreground">
            {group.lines.map((line) => (
              <li key={line.key} className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate" title={line.name}>
                  {line.name}
                </span>
                <span className="w-10 shrink-0 text-right tabular">{formatNumber(line.value)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

const SIZE = 132;
const STROKE = 18;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Surface left between two segments, along the ring. */
const GAP = 2;

/** A ring split by forfait, the total in the middle. Segments start at twelve o'clock, clockwise. */
function Donut({ scope, series }: { scope: ShareScope; series: Slot[] }) {
  const gap = scope.segments.length > 1 ? GAP : 0;
  // Where each segment starts along the ring: after the segments before it.
  const starts = scope.segments.map((_, i) => scope.segments.slice(0, i).reduce((sum, s) => sum + s.value, 0));
  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="shrink-0"
      role="img"
      aria-label={`${scope.name} : ${formatNumber(scope.total)} vente${scope.total > 1 ? "s" : ""}`}
    >
      <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="var(--muted)" strokeWidth={STROKE} />
      <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
        {scope.segments.map((segment, i) => {
          const slot = series[segment.slot];
          const length = (segment.value / scope.total) * CIRCUMFERENCE;
          return (
            <circle
              key={slot.key}
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              stroke={slot.color}
              strokeWidth={STROKE}
              // A sliver stays visible; the gap is taken from the segment, not added to the ring.
              strokeDasharray={`${Math.max(length - gap, 1)} ${CIRCUMFERENCE}`}
              strokeDashoffset={-(starts[i] / scope.total) * CIRCUMFERENCE}
              className="transition-opacity hover:opacity-80"
            >
              <title>{`${slot.name} : ${formatNumber(segment.value)} (${formatPercent(segment.value / scope.total)})`}</title>
            </circle>
          );
        })}
      </g>
      <text x="50%" y="46%" textAnchor="middle" dominantBaseline="central" className="fill-foreground text-xl font-semibold tabular">
        {formatNumber(scope.total)}
      </text>
      <text x="50%" y="63%" textAnchor="middle" dominantBaseline="central" className="fill-muted-foreground text-[0.6875rem]">
        ventes
      </text>
    </svg>
  );
}
