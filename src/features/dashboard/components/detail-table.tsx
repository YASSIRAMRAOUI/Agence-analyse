"use client";

import { Fragment, useState } from "react";
import { NativeSelect } from "@/components/crud/fields";
import { PINNED, PINNED_HEAD_TINT } from "@/components/data-table/pinned";
import { ExcelButton } from "@/components/excel-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { detailRows, type DetailLine, type DetailPeriod, type DetailView } from "../view";
import { ChildCell, GroupCell, useExpanded } from "./group-rows";
import { UsersOption } from "./users-option";

/** What the table covers: the whole month, one of its days, or one of its weeks. */
const SCOPES = [
  { key: "forfait", label: "Par forfait" },
  { key: "day", label: "Par jour" },
  { key: "week", label: "Par semaine" },
] as const;

type ScopeKey = (typeof SCOPES)[number]["key"];

/**
 * Sales of each agency by offer, unfolded to the people who sold there: over
 * the month, or over the day or the week chosen. The columns stay the same.
 */
export function DetailTable({
  views,
  month,
}: {
  views: {
    forfait: DetailView;
    /** Days and weeks of the month that have a report, in order. */
    day: DetailPeriod[];
    week: DetailPeriod[];
  };
  /** First day of the month shown, for the name of the exported file. */
  month: string;
}) {
  const [scope, setScope] = useState<ScopeKey>("forfait");
  const [chosen, setChosen] = useState<{ day?: string; week?: string }>({});
  const [withUsers, setWithUsers] = useState(true);
  const { open, toggle } = useExpanded();

  const periods = scope === "forfait" ? [] : views[scope];
  // The most recent day or week first comes to mind; one that is gone (another month) falls back to it.
  const period = scope === "forfait" ? undefined : (periods.find((p) => p.key === chosen[scope]) ?? periods.at(-1));
  const view = scope === "forfait" ? views.forfait : period?.view;
  const file = scope === "forfait" ? `ventes-${month.slice(0, 7)}` : `ventes-${period?.slug ?? scope}${scope === "week" ? `-${month.slice(0, 7)}` : ""}`;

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
            value={scope}
            onValueChange={(value) => value && setScope(value as ScopeKey)}
            aria-label="Période du tableau"
          >
            {SCOPES.map((s) => (
              <ToggleGroupItem key={s.key} value={s.key}>
                {s.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {scope !== "forfait" && period && (
            <NativeSelect
              value={period.key}
              onChange={(e) => setChosen((current) => ({ ...current, [scope]: e.target.value }))}
              aria-label={scope === "day" ? "Jour" : "Semaine"}
              className="w-auto min-w-40"
            >
              {periods.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          )}
          {view && (
            <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
              <UsersOption checked={withUsers} onChange={setWithUsers} />
              <ExcelButton
                fileName={file}
                label="le tableau"
                sheet={() => ({ name: period?.label ?? "Par forfait", rows: detailRows(view, withUsers), stickyColumns: withUsers ? 2 : 1 })}
              />
            </div>
          )}
        </div>
        {view ? (
          <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow className="hover:bg-transparent">
                  <TableHead className={cn(PINNED, PINNED_HEAD_TINT)}>Agence</TableHead>
                  {view.columns.map((column) => (
                    <TableHead key={column.key} className="text-right">
                      {column.label}
                    </TableHead>
                  ))}
                  {view.withTotal && <TableHead className="text-right">Total</TableHead>}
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
        ) : (
          <p className="text-sm text-muted-foreground">Aucun rapport pour ce mois.</p>
        )}
      </CardContent>
    </Card>
  );
}

function Cells({ line, view }: { line: Pick<DetailLine, "counts" | "total">; view: DetailView }) {
  return (
    <>
      {view.columns.map((column, i) => (
        <TableCell key={column.key} className="text-right tabular">
          <Count value={line.counts[i]} />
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

/** A count; zero in red. */
function Count({ value }: { value: number }) {
  return value === 0 ? <span className="font-normal text-status-critical">0</span> : formatNumber(value);
}
