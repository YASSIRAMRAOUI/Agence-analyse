"use client";

import { PINNED, PINNED_HEAD_TINT } from "@/components/data-table/pinned";
import { ExcelButton } from "@/components/excel-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PaceRate } from "@/features/tracking/components/pace";
import { DASH, formatCount, formatRealised } from "@/features/tracking/display";
import { formatDecimal, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { comparisonObjectiveRows, comparisonRows, type Comparison, type Standing } from "../compare";

const STANDING_TONE: Record<Exclude<Standing, null>, string> = {
  high: "font-semibold text-status-good",
  low: "font-semibold text-status-critical",
};
const MINUS = "−";
/** The first column, pinned while the figures scroll sideways; the user's line is tinted. */
const firstCell = (mine: boolean) => cn(PINNED, mine ? PINNED_HEAD_TINT : "bg-card");

function TeamName({ name, mine }: { name: string; mine: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="font-medium">{name}</span>
      {mine && (
        <Badge variant="secondary" className="font-normal">
          Moi
        </Badge>
      )}
    </span>
  );
}

/** A gap with the user's team: what the team did more (+) or less (−). */
function Gap({ value, decimal }: { value: number | null; decimal: boolean }) {
  if (value == null) return null;
  const text = decimal ? formatDecimal(Math.abs(value)) : formatNumber(Math.abs(value));
  const shown = Math.abs(value) < (decimal ? 0.05 : 1) ? "=" : `${value > 0 ? "+" : MINUS}${text}`;
  return <span className="block text-xs font-normal text-muted-foreground">{shown} vs moi</span>;
}

/** Sales of each team by forfait, in total and per person: the highest of a column in green, the lowest in red. */
export function SalesComparison({ comparison, month }: { comparison: Comparison; month: string }) {
  const perPerson = comparison.columns.length - 1;
  const hasMine = comparison.lines.some((l) => l.mine);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ventes par forfait</CardTitle>
        <CardDescription>
          En vert le plus haut de chaque colonne, en rouge le plus bas{hasMine ? " ; sous chaque chiffre, l'écart avec mon équipe" : ""}.
        </CardDescription>
        <CardAction>
          <ExcelButton fileName={`comparaison-${month.slice(0, 7)}`} label="la comparaison" sheet={() => ({ name: "Ventes par forfait", rows: comparisonRows(comparison), stickyColumns: 1 })} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(PINNED, PINNED_HEAD_TINT)}>Équipe</TableHead>
                <TableHead className="text-right">Personnes</TableHead>
                {comparison.columns.map((column) => (
                  <TableHead key={column.key} className="text-right">
                    {column.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {comparison.lines.map((line) => (
                <TableRow key={line.key} className={cn("align-top", line.mine && "bg-muted/40")}>
                  <TableCell className={firstCell(line.mine)}>
                    <TeamName name={line.name} mine={line.mine} />
                  </TableCell>
                  <TableCell className="text-right tabular">
                    {formatNumber(line.people)}
                    {line.missing > 0 && <span className="block text-xs text-muted-foreground">dont {formatNumber(line.missing)} absents</span>}
                  </TableCell>
                  {line.values.map((value, c) => {
                    const standing = line.standings[c];
                    return (
                      <TableCell key={comparison.columns[c].key} className={cn("text-right tabular", c >= perPerson - 1 && "font-medium")}>
                        <span className={cn(standing ? STANDING_TONE[standing] : value === 0 && "text-status-critical")}>
                          {value == null ? DASH : c === perPerson ? formatDecimal(value) : formatNumber(value)}
                        </span>
                        <Gap value={line.versusMine[c]} decimal={c === perPerson} />
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

/** Each team's month against its own main objectives: sales / objective and where the month is heading. */
export function ObjectivesComparison({ objectives, month }: { objectives: NonNullable<Comparison["objectives"]>; month: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Objectifs du mois</CardTitle>
        <CardDescription>Chaque équipe face à ses propres objectifs : réalisé / objectif, et le taux prévu en fin de mois.</CardDescription>
        <CardAction>
          <ExcelButton
            fileName={`comparaison-objectifs-${month.slice(0, 7)}`}
            label="les objectifs comparés"
            sheet={() => ({ name: "Objectifs", rows: comparisonObjectiveRows(objectives), stickyColumns: 1 })}
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(PINNED, PINNED_HEAD_TINT)}>Équipe</TableHead>
                {objectives.columns.map((name) => (
                  <TableHead key={name} className="text-right">
                    {name}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {objectives.lines.map((line) => (
                <TableRow key={line.key} className={cn("align-top", line.mine && "bg-muted/40")}>
                  <TableCell className={firstCell(line.mine)}>
                    <TeamName name={line.name} mine={line.mine} />
                  </TableCell>
                  {line.cells.map((cell, c) => (
                    <TableCell key={objectives.columns[c]} className="text-right">
                      {!cell || cell.realised == null ? (
                        <span className="tabular text-muted-foreground">{cell?.objective == null ? DASH : `${DASH} / ${formatCount(cell.objective)}`}</span>
                      ) : (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="tabular">{formatRealised(cell.realised, cell.objective)}</span>
                          {cell.projectedRate != null && <PaceRate rate={cell.projectedRate} className="text-xs" />}
                        </div>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
