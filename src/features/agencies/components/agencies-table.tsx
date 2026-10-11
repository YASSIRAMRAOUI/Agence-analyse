"use client";

import { ChevronRight, Pencil, Trash2 } from "lucide-react";
import { Fragment, useState } from "react";
import { ConfirmAction } from "@/components/crud/confirm-action";
import { PINNED, PINNED_HALF_TINT, PINNED_HEAD_TINT } from "@/components/data-table/pinned";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { removeAgencyAction } from "@/features/agencies/actions";
import type { SalesSummary } from "@/features/sales/pivot";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AgencyDialog } from "./agency-dialog";
import { AgencyUsers, type UserChoice } from "./agency-users";
import { NUMERIC, PINNED_CELL, PINNED_TEXT, SalesCells, type OfferColumn } from "./cells";

const ICON_BUTTON = { variant: "ghost", size: "icon-sm", className: "text-muted-foreground" } as const;

/**
 * The user's agencies with their sales of the period per offer. A row opens
 * on the users who work in the agency.
 */
export function AgenciesTable({
  summary,
  types,
  users,
}: {
  summary: SalesSummary;
  /** Offers shown as columns. */
  types: OfferColumn[];
  users: UserChoice[];
}) {
  // Kept by agency id: the rows stay open when the data is refreshed after a change.
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const toggle = (agencyId: number) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(agencyId)) next.add(agencyId);
      return next;
    });
  // A single offer column already is the total.
  const showTotal = types.length !== 1;
  const columnCount = 3 + types.length + (showTotal ? 1 : 0);
  const attached = summary.agencies.map((a) => a.sellers.filter((s) => s.attached).length);

  return (
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn(PINNED, PINNED_HEAD_TINT, "pl-11")}>Agence</TableHead>
            <TableHead className={NUMERIC}>CDC</TableHead>
            {types.map((type) => (
              <TableHead key={type.id} className={NUMERIC}>
                {type.name}
              </TableHead>
            ))}
            {showTotal && <TableHead className={NUMERIC}>Total</TableHead>}
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {summary.agencies.map((agency, index) => {
            const open = expanded.has(agency.agencyId);
            return (
              <Fragment key={agency.agencyId}>
                <TableRow
                  className="group/row cursor-pointer"
                  onClick={(event) => {
                    const target = event.target as Element;
                    // Buttons act for themselves, and clicks in their dialogs reach the row through React only.
                    if (!event.currentTarget.contains(target) || target.closest("button")) return;
                    toggle(agency.agencyId);
                  }}
                >
                  <TableCell className={PINNED_CELL}>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => toggle(agency.agencyId)}
                        aria-expanded={open}
                        aria-label={`${open ? "Masquer" : "Afficher"} les utilisateurs de ${agency.name}`}
                      >
                        <ChevronRight className={cn("transition-transform", open && "rotate-90")} />
                      </Button>
                      <div className={PINNED_TEXT}>
                        <div className="font-medium">{agency.name}</div>
                        {agency.code && <div className="text-xs text-muted-foreground">{agency.code}</div>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className={NUMERIC}>{formatNumber(attached[index])}</TableCell>
                  <SalesCells line={agency} types={types} showTotal={showTotal} />
                  <TableCell>
                    <div className="flex items-center justify-end">
                      <AgencyDialog
                        agency={{ id: agency.agencyId, code: agency.code, name: agency.name }}
                        trigger={
                          <Button {...ICON_BUTTON} aria-label={`Modifier ${agency.name}`} title="Modifier">
                            <Pencil />
                          </Button>
                        }
                      />
                      <ConfirmAction
                        trigger={
                          <Button {...ICON_BUTTON} aria-label={`Supprimer ${agency.name}`} title="Supprimer">
                            <Trash2 />
                          </Button>
                        }
                        title={`Supprimer « ${agency.name} » ?`}
                        description="L'agence est retirée de vos agences ; ses utilisateurs restent, sans agence."
                        action={removeAgencyAction.bind(null, agency.agencyId)}
                      />
                    </div>
                  </TableCell>
                </TableRow>
                {open && <AgencyUsers agency={agency} types={types} showTotal={showTotal} users={users} columnCount={columnCount} />}
              </Fragment>
            );
          })}
        </TableBody>
        <TableFooter>
          <TableRow className="hover:bg-transparent">
            <TableCell className={cn(PINNED, PINNED_HALF_TINT, "pl-11")}>Total</TableCell>
            <TableCell className={NUMERIC}>{formatNumber(attached.reduce((sum, n) => sum + n, 0))}</TableCell>
            <SalesCells line={summary} types={types} showTotal={showTotal} />
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
