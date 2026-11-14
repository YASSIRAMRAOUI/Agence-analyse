"use client";

import Link from "next/link";
import { useState } from "react";
import { ExcelButton } from "@/components/excel-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatNumber } from "@/lib/format";
import { objectiveRows, type ObjectivesView } from "../view";
import { ObjectivesTable } from "./objectives-table";
import { UsersOption } from "./users-option";

type Scope = "main" | "all";

/** The month against its objectives: the main ones, or all of them, and the table as an Excel file. */
export function ObjectivesCard({
  view,
  month,
}: {
  view: ObjectivesView;
  /** First day of the month shown, for the name of the exported file. */
  month: string;
}) {
  const [scope, setScope] = useState<Scope>("main");
  const [withUsers, setWithUsers] = useState(true);
  const all = scope === "all";
  const shown = view.columns.flatMap((column, i) => (all || column.main ? [i] : []));
  const uncounted = shown.map((i) => view.columns[i]).filter((column) => !column.counted);
  const hasMore = view.columns.some((column) => !column.main);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Objectifs du mois</CardTitle>
        <CardDescription>
          Temps écoulé : {formatNumber(view.worked)} / {formatNumber(view.workingDays)} jours ouvrables
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {hasMore && (
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={scope}
              onValueChange={(value) => value && setScope(value as Scope)}
              aria-label="Objectifs affichés"
            >
              <ToggleGroupItem value="main">Principaux</ToggleGroupItem>
              <ToggleGroupItem value="all">Tous les objectifs</ToggleGroupItem>
            </ToggleGroup>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
            <UsersOption checked={withUsers} onChange={setWithUsers} />
            <ExcelButton
              fileName={`objectifs-${month.slice(0, 7)}`}
              label="les objectifs du mois"
              sheet={() => ({ name: "Objectifs", rows: objectiveRows(view, all, withUsers), stickyColumns: withUsers ? 2 : 1 })}
            />
          </div>
        </div>
        <ObjectivesTable view={view} shown={shown} />
        {uncounted.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {uncounted.map((column) => column.name).join(", ")} : ventes non comptées, aucune offre de ce nom dans{" "}
            <Link href="/forfaits" className="underline underline-offset-4 hover:text-foreground">
              Forfaits
            </Link>
            .
          </p>
        )}
      </CardContent>
    </Card>
  );
}
