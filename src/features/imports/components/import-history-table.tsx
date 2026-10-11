"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { LocalDateTime } from "@/components/local-date-time";
import type { ImportListRow } from "@/features/imports/queries";
import { formatDateTime, formatMoney, formatNumber, formatRange } from "@/lib/format";
import { DeleteImportButton } from "./delete-import-button";
import { ImportEffect } from "./import-effect";

export function ImportHistoryTable({ rows }: { rows: ImportListRow[] }) {
  const columns = useMemo<ColumnDef<ImportListRow>[]>(
    () => [
      {
        id: "importedAt",
        accessorFn: (r) => new Date(r.importedAt).getTime(),
        header: "Importé le",
        meta: { label: "Importé le", exportValue: (r) => formatDateTime(r.importedAt) },
        cell: ({ row: { original: r } }) => <LocalDateTime value={r.importedAt} className="tabular" />,
      },
      {
        id: "file",
        accessorFn: (r) => r.fileName ?? "Texte collé",
        header: "Fichier",
        meta: { label: "Fichier" },
        cell: ({ row: { original: r } }) => (
          <Link href={`/imports/${r.id}`} className="block max-w-72 truncate font-medium hover:underline">
            {r.fileName ?? "Texte collé"}
          </Link>
        ),
      },
      {
        id: "period",
        accessorKey: "periodStart",
        header: "Jour(s) couvert(s)",
        meta: { label: "Période", exportValue: (r) => formatRange(r.periodStart, r.periodEnd) },
        cell: ({ row: { original: r } }) => <span className="tabular">{formatRange(r.periodStart, r.periodEnd)}</span>,
      },
      {
        id: "rowCount",
        accessorKey: "rowCount",
        header: "Commandes",
        meta: { label: "Commandes", align: "right" },
        cell: ({ getValue }) => formatNumber(getValue<number>()),
      },
      {
        id: "amount",
        accessorKey: "totalAmountCents",
        header: "Montant",
        meta: { label: "Montant (MAD)", align: "right", exportValue: (r) => r.totalAmountCents / 100 },
        cell: ({ getValue }) => formatMoney(getValue<number>(), { round: true }),
      },
      {
        id: "effect",
        header: "Effet",
        enableSorting: false,
        meta: { label: undefined },
        cell: ({ row: { original: r } }) => <ImportEffect stats={r.stats} />,
      },
      {
        id: "checks",
        accessorFn: (r) => r.checks.filter((c) => !c.ok).length + r.warnings.length,
        header: "Contrôles",
        meta: { label: "Points à vérifier" },
        cell: ({ row: { original: r } }) => {
          const failed = r.checks.filter((c) => !c.ok).length;
          const issues = failed + r.warnings.length;
          return issues === 0 ? (
            <span className="inline-flex items-center gap-1 text-sm">
              <CircleCheck className="size-4 text-status-good" aria-hidden /> OK
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-sm">
              <TriangleAlert className="size-4 text-status-serious" aria-hidden />
              {issues} point{issues > 1 ? "s" : ""} à vérifier
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        enableHiding: false,
        meta: { align: "right" },
        cell: ({ row: { original: r } }) => <DeleteImportButton importId={r.id} label={r.fileName ?? "Texte collé"} compact />,
      },
    ],
    [],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      initialSorting={[{ id: "importedAt", desc: true }]}
      searchPlaceholder="Nom de fichier, date…"
      exportName="historique_imports"
      emptyMessage="Aucun import pour l'instant."
      pageSize={25}
    />
  );
}
