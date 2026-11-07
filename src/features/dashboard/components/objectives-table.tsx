"use client";

import { Fragment } from "react";
import { PINNED, PINNED_HEAD_TINT } from "@/components/data-table/pinned";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PaceRate } from "@/features/tracking/components/pace";
import { DASH, formatCount, formatRealised } from "@/features/tracking/display";
import { cn } from "@/lib/utils";
import type { ObjectiveCell, ObjectiveLine, ObjectivesView } from "../view";
import { ChildCell, GroupCell, useExpanded } from "./group-rows";

/** Sales against the month's objectives: each agency, unfolded to its users, and the total. */
export function ObjectivesTable({
  view,
  shown,
}: {
  view: ObjectivesView;
  /** Indexes of the columns to show, in order. */
  shown: number[];
}) {
  const { open, toggle } = useExpanded();
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(PINNED, PINNED_HEAD_TINT)}>Agence</TableHead>
            {shown.map((i) => (
              <TableHead key={view.columns[i].key} className={cn("text-right", view.columns[i].name.length > 12 && "min-w-20 whitespace-normal")}>
                {view.columns[i].name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {view.agencies.map((agency) => {
            const isOpen = open.has(agency.key);
            const expandable = agency.members.length > 0;
            return (
              <Fragment key={agency.key}>
                <TableRow
                  className={cn("group/row font-medium", expandable && "cursor-pointer")}
                  onClick={expandable ? () => toggle(agency.key) : undefined}
                >
                  <GroupCell
                    name={agency.name}
                    open={isOpen}
                    expandable={expandable}
                    onToggle={() => toggle(agency.key)}
                    className="align-top"
                  />
                  <Cells line={agency} view={view} shown={shown} />
                </TableRow>
                {isOpen &&
                  agency.members.map((member) => (
                    <TableRow key={member.key} className="group/row">
                      <ChildCell name={member.name} className="align-top" />
                      <Cells line={member} view={view} shown={shown} />
                    </TableRow>
                  ))}
              </Fragment>
            );
          })}
        </TableBody>
        <TableFooter>
          <TableRow className="hover:bg-transparent">
            <ChildCell name={view.total.name} tint className="align-top" />
            <Cells line={view.total} view={view} shown={shown} />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

function Cells({ line, view, shown }: { line: ObjectiveLine; view: ObjectivesView; shown: number[] }) {
  return (
    <>
      {shown.map((i) => (
        <TableCell key={view.columns[i].key} className="text-right align-top">
          <Achievement cell={line.cells[i]} />
        </TableCell>
      ))}
    </>
  );
}

/** "réalisé / objectif", and under it where the month is heading; without objective, the sales alone. */
function Achievement({ cell }: { cell: ObjectiveCell | null }) {
  if (!cell) return <span className="text-muted-foreground">{DASH}</span>;
  if (cell.realised == null) {
    return <span className="tabular text-muted-foreground">{cell.objective == null ? DASH : `${DASH} / ${formatCount(cell.objective)}`}</span>;
  }
  return (
    <div className="flex flex-col items-end gap-0.5">
      {cell.realised === 0 ? (
        // No sale yet: the zero in red, as everywhere else.
        <span className="tabular">
          <span className="font-normal text-status-critical">0</span>
          {cell.objective != null && ` / ${formatCount(cell.objective)}`}
        </span>
      ) : (
        <span className="tabular">{formatRealised(cell.realised, cell.objective)}</span>
      )}
      {cell.projectedRate != null && <PaceRate rate={cell.projectedRate} className="text-xs" />}
    </div>
  );
}
