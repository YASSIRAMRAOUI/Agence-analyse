"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { Delta } from "@/components/kpi/delta";
import type { SellerPeriodRow } from "@/features/sellers/queries";
import type { DateRange } from "@/lib/dates";
import { formatDate, formatMoney, formatNumber, relativeChange } from "@/lib/format";

export function SellersTable({
  rows,
  range,
  coveredDays,
  compareWithPrevious,
  rangeQuery,
}: {
  rows: SellerPeriodRow[];
  range: DateRange;
  coveredDays: number;
  compareWithPrevious: boolean;
  rangeQuery: string;
}) {
  const columns = useMemo<ColumnDef<SellerPeriodRow>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        header: "Vendeur",
        meta: { label: "Vendeur" },
        cell: ({ row: { original: s } }) => (
          <Link href={`/commandes${rangeQuery}&seller=${s.id}`} className="font-medium hover:underline" title="Voir ses commandes">
            {s.name}
          </Link>
        ),
      },
      {
        id: "agencies",
        accessorFn: (s) => s.agencies.map((a) => a.name).join(" · "),
        header: "Agence(s)",
        enableSorting: false,
        meta: { label: "Agences" },
        cell: ({ row: { original: s } }) =>
          s.agencies.length === 0 ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <div className="flex max-w-72 flex-col">
              {s.agencies.map((a) => (
                <Link key={a.id} href={`/agences/${a.id}${rangeQuery}`} className="truncate hover:underline">
                  {a.name}
                </Link>
              ))}
            </div>
          ),
      },
      {
        id: "orders",
        accessorKey: "orders",
        header: "Commandes",
        meta: { label: "Commandes", align: "right" },
        cell: ({ row: { original: s } }) => (
          <div className="flex flex-col items-end">
            <span className="font-medium">{formatNumber(s.orders)}</span>
            {compareWithPrevious && (
              <Delta change={relativeChange(s.orders, s.previousOrders)} reference={`(${formatNumber(s.previousOrders)})`} />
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
      { id: "acquisitions", accessorKey: "acquisitions", header: "Acq.", meta: { label: "Acquisitions", align: "right" } },
      { id: "migrations", accessorKey: "migrations", header: "Migr.", meta: { label: "Migrations", align: "right" } },
      {
        id: "amount",
        accessorKey: "amountCents",
        header: "Montant",
        meta: { label: "Montant (MAD)", align: "right", csv: (s) => s.amountCents / 100 },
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
        meta: { label: "Dernière commande", align: "right" },
        cell: ({ getValue }) => (getValue<string | null>() ? formatDate(getValue<string>()) : "—"),
      },
    ],
    [compareWithPrevious, coveredDays, rangeQuery],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      initialSorting={[{ id: "orders", desc: true }]}
      initialHidden={["previousOrders"]}
      searchPlaceholder="Vendeur ou agence…"
      exportName={`vendeurs_${range.from}_${range.to}`}
      emptyMessage="Aucun vendeur."
      pageSize={50}
    />
  );
}
