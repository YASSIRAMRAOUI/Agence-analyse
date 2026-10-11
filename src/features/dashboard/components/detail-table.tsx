"use client";

import { Fragment, useState } from "react";
import { PINNED, PINNED_HEAD_TINT } from "@/components/data-table/pinned";
import { ExcelButton } from "@/components/excel-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { detailRows, type DetailLine, type DetailView } from "../view";
import { ChildCell, GroupCell, useExpanded } from "./group-rows";

const VIEWS = [
  { key: "forfait", label: "Par forfait", file: "par-forfait", sheet: "Par forfait" },
  { key: "day", label: "Par jour", file: "par-jour", sheet: "Par jour" },
  { key: "week", label: "Par semaine", file: "par-semaine", sheet: "Par semaine" },
] as const;

type ViewKey = (typeof VIEWS)[number]["key"];

/** Header cells share their baseline, whether they hold one line or two. */
const HEAD = "h-auto py-2.5 align-bottom";

/** Sales of each agency, unfolded to the people who sold there, by offer, by day or by week. */
export function DetailTable({
  views,
  month,
}: {
  views: Record<ViewKey, DetailView>;
  /** First day of the month shown, for the name of the exported file. */
  month: string;
}) {
  const [viewKey, setViewKey] = useState<ViewKey>("forfait");
  const { open, toggle } = useExpanded();
  const view = views[viewKey];
  const current = VIEWS.find((v) => v.key === viewKey)!;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Détail</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={viewKey}
            onValueChange={(value) => value && setViewKey(value as ViewKey)}
            aria-label="Colonnes du tableau"
          >
            {VIEWS.map((v) => (
              <ToggleGroupItem key={v.key} value={v.key}>
                {v.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ExcelButton
            fileName={`ventes-${current.file}-${month.slice(0, 7)}`}
            label="le tableau"
            sheet={() => ({ name: current.sheet, rows: detailRows(view) })}
            className="ml-auto"
          />
        </div>
        <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead className={cn(PINNED, PINNED_HEAD_TINT, HEAD)}>Agence</TableHead>
                {view.columns.map((column) => (
                  <TableHead
                    key={column.key}
                    className={cn(HEAD, "text-right", !column.covered && "text-muted-foreground")}
                    title={column.covered ? undefined : "Pas de rapport"}
                  >
                    {column.over && <span className="block text-[0.6875rem] leading-tight font-normal text-muted-foreground">{column.over}</span>}
                    <span className="tabular">{column.label}</span>
                    {column.under && <span className="block text-[0.6875rem] leading-tight font-normal text-muted-foreground">{column.under}</span>}
                  </TableHead>
                ))}
                {view.withTotal && <TableHead className={cn(HEAD, "text-right")}>Total</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.agencies.map((agency) => {
                const isOpen = open.has(agency.key);
                const expandable = agency.people.length > 0;
                return (
                  <Fragment key={agency.key}>
                    <TableRow
                      className={cn("group/row font-medium", expandable && "cursor-pointer")}
                      onClick={expandable ? () => toggle(agency.key) : undefined}
                    >
                      <GroupCell name={agency.name} open={isOpen} expandable={expandable} onToggle={() => toggle(agency.key)} />
                      <Cells line={agency} view={view} />
                    </TableRow>
                    {isOpen &&
                      agency.people.map((person) => (
                        <TableRow key={person.key} className="group/row">
                          <ChildCell name={person.name} note={person.other ? "autre" : null} />
                          <Cells line={person} view={view} />
                        </TableRow>
                      ))}
                  </Fragment>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow className="hover:bg-transparent">
                <ChildCell name="Total" tint />
                <Cells line={{ counts: view.totals, total: view.total }} view={view} />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function Cells({ line, view }: { line: Pick<DetailLine, "counts" | "total">; view: DetailView }) {
  return (
    <>
      {view.columns.map((column, i) => (
        <TableCell key={column.key} className="text-right tabular">
          {column.covered ? <Count value={line.counts[i]} /> : <span className="text-muted-foreground">·</span>}
        </TableCell>
      ))}
      {view.withTotal && (
        <TableCell className="text-right font-medium tabular">
          <Count value={line.total} />
        </TableCell>
      )}
    </>
  );
}

/** A count; zero is written, but muted. */
function Count({ value }: { value: number }) {
  return value === 0 ? <span className="font-normal text-muted-foreground">0</span> : formatNumber(value);
}
