"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { Delta } from "@/components/kpi/delta";
import { Sparkline } from "@/components/kpi/sparkline";
import { TargetMeter } from "@/components/kpi/target-meter";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { TableCell, TableRow } from "@/components/ui/table";
import type { AgencyPeriodRow } from "@/features/agencies/queries";
import { daysBetween, type DateRange } from "@/lib/dates";
import { formatDate, formatDayCount, formatMoney, formatNumber, relativeChange } from "@/lib/format";

export function AgenciesTable({
  rows,
  range,
  coveredDays,
  compareWithPrevious,
  rangeQuery,
}: {
  rows: AgencyPeriodRow[];
  range: DateRange;
  coveredDays: number;
  /** False when the previous period has no data (no meaningful comparison). */
  compareWithPrevious: boolean;
  /** Query string carrying the period to agency pages. */
  rangeQuery: string;
}) {
  const [hideIdle, setHideIdle] = useState(false);
  const data = useMemo(() => (hideIdle ? rows.filter((r) => r.orders > 0) : rows), [rows, hideIdle]);
  const hasZones = rows.some((r) => r.zone);
  const hasTargets = rows.some((r) => r.monthlyTarget);

  const columns = useMemo<ColumnDef<AgencyPeriodRow>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: "Agence",
        meta: { label: "Agence", search: (r) => `${r.name} ${r.code ?? ""} ${r.zone ?? ""} ${r.city ?? ""} ${r.manager ?? ""}` },
        cell: ({ row: { original: r } }) => (
          <div className="flex min-w-48 flex-col">
            <Link href={`/agences/${r.id}${rangeQuery}`} className="font-medium hover:underline">
              {r.name}
            </Link>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {r.code}
              {!r.isActive && (
                <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                  Inactive
                </Badge>
              )}
            </span>
          </div>
        ),
      },
      { id: "code", accessorKey: "code", header: "Code", meta: { label: "Code" } },
      { id: "zone", accessorKey: "zone", header: "Zone", meta: { label: "Zone" }, cell: ({ getValue }) => getValue<string>() ?? "—" },
      {
        id: "orders",
        accessorKey: "orders",
        header: "Commandes",
        meta: { label: "Commandes", align: "right" },
        cell: ({ row: { original: r } }) => (
          <div className="flex flex-col items-end">
            <span className="font-medium">{formatNumber(r.orders)}</span>
            {compareWithPrevious && (
              <Delta change={relativeChange(r.orders, r.previousOrders)} reference={`(${formatNumber(r.previousOrders)})`} />
            )}
          </div>
        ),
      },
      {
        id: "previousOrders",
        accessorKey: "previousOrders",
        header: "Période préc.",
        meta: { label: "Commandes période précédente", align: "right" },
      },
      {
        id: "trend",
        header: "Tendance",
        enableSorting: false,
        meta: { label: undefined },
        cell: ({ row: { original: r } }) => <Sparkline values={r.daily} width={88} height={24} />,
      },
      { id: "acquisitions", accessorKey: "acquisitions", header: "Acq.", meta: { label: "Acquisitions", align: "right" } },
      { id: "migrations", accessorKey: "migrations", header: "Migr.", meta: { label: "Migrations", align: "right" } },
      {
        id: "amount",
        accessorKey: "amountCents",
        header: "Montant",
        meta: { label: "Montant (MAD)", align: "right", csv: (r) => r.amountCents / 100 },
        cell: ({ getValue }) => formatMoney(getValue<number>(), { round: true }),
      },
      {
        id: "activeDays",
        accessorKey: "activeDays",
        header: "Jours actifs",
        meta: { label: "Jours actifs", align: "right" },
        cell: ({ getValue }) => (
          <span>
            {formatNumber(getValue<number>())}
            <span className="text-muted-foreground"> / {formatNumber(coveredDays)}</span>
          </span>
        ),
      },
      {
        id: "lastOrderDate",
        accessorKey: "lastOrderDate",
        header: "Dernière commande",
        sortUndefined: "last",
        meta: { label: "Dernière commande", align: "right" },
        cell: ({ getValue }) => {
          const last = getValue<string | null>();
          if (!last) return <span className="text-muted-foreground">—</span>;
          const idle = daysBetween(last, range.to);
          return (
            <div className="flex flex-col items-end">
              <span>{formatDate(last)}</span>
              <span className={idle > 7 ? "text-xs text-delta-down" : "text-xs text-muted-foreground"}>
                {idle === 0 ? "dernier jour" : `il y a ${formatDayCount(idle)}`}
              </span>
            </div>
          );
        },
      },
      {
        id: "target",
        accessorFn: (r) => (r.monthlyTarget ? r.monthOrders / r.monthlyTarget : null),
        header: "Objectif du mois",
        sortUndefined: "last",
        meta: {
          label: "Objectif mensuel",
          csv: (r) => (r.monthlyTarget ? `${r.monthOrders}/${r.monthlyTarget}` : ""),
        },
        cell: ({ row: { original: r } }) =>
          r.monthlyTarget ? <TargetMeter value={r.monthOrders} target={r.monthlyTarget} /> : <span className="text-muted-foreground">—</span>,
      },
    ],
    [compareWithPrevious, coveredDays, range.to, rangeQuery],
  );

  const hidden = ["code", "previousOrders", ...(hasZones ? [] : ["zone"]), ...(hasTargets ? [] : ["target"])];

  return (
    <DataTable
      columns={columns}
      data={data}
      initialSorting={[{ id: "orders", desc: true }]}
      initialHidden={hidden}
      searchPlaceholder="Agence, code, zone…"
      exportName={`agences_${range.from}_${range.to}`}
      emptyMessage="Aucune agence."
      pageSize={50}
      toolbar={
        <div className="flex items-center gap-2">
          <Checkbox id="hide-idle" checked={hideIdle} onCheckedChange={(v) => setHideIdle(v === true)} />
          <Label htmlFor="hide-idle" className="text-sm font-normal">
            Masquer les agences sans commande
          </Label>
        </div>
      }
      footer={(filtered) => {
        const sum = (pick: (r: AgencyPeriodRow) => number) => filtered.reduce((s, r) => s + pick(r.original), 0);
        return (
          <TableRow>
            <TableCell colSpan={99} className="text-sm">
              <span className="font-medium">Total : {formatNumber(sum((r) => r.orders))} commandes</span>
              <span className="text-muted-foreground">
                {" "}
                · {formatNumber(sum((r) => r.acquisitions))} acquisitions · {formatNumber(sum((r) => r.migrations))} migrations ·{" "}
                {formatMoney(sum((r) => r.amountCents), { round: true })}
              </span>
            </TableCell>
          </TableRow>
        );
      }}
    />
  );
}
