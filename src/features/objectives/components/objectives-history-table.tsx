"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Trash2 } from "lucide-react";
import { useMemo } from "react";
import { ConfirmAction } from "@/components/crud/confirm-action";
import { DataTable } from "@/components/data-table/data-table";
import { PINNED, PINNED_HEAD_TINT } from "@/components/data-table/pinned";
import { LocalDateTime } from "@/components/local-date-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMonth, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteObjectivesUploadAction } from "../actions";
import type { ObjectivesUpload } from "../service";

const FILE_FALLBACK = "Fichier sans nom";

/** Every objectives upload, most recent month first; the file of each one can be downloaded again. */
export function ObjectivesHistoryTable({ uploads }: { uploads: ObjectivesUpload[] }) {
  const columns = useMemo<ColumnDef<ObjectivesUpload>[]>(
    () => [
      {
        id: "month",
        accessorKey: "month",
        header: "Mois",
        meta: {
          search: (u) => formatMonth(u.month),
          headerClassName: cn(PINNED, PINNED_HEAD_TINT),
          cellClassName: cn(PINNED, "bg-card transition-colors group-hover/row:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))]"),
        },
        cell: ({ row: { original: u } }) => <span className="inline-block first-letter:uppercase">{formatMonth(u.month)}</span>,
      },
      {
        id: "file",
        accessorFn: (u) => u.fileName ?? "",
        header: "Fichier",
        cell: ({ row: { original: u } }) => (
          <a href={`/api/objectifs/${u.id}/fichier`} download className="block max-w-40 truncate font-medium hover:underline sm:max-w-72">
            {u.fileName ?? FILE_FALLBACK}
          </a>
        ),
      },
      {
        id: "importedAt",
        accessorFn: (u) => new Date(u.importedAt).getTime(),
        header: "Importé le",
        meta: { search: () => null, headerClassName: "hidden md:table-cell", cellClassName: "hidden md:table-cell" },
        cell: ({ row: { original: u } }) => <LocalDateTime value={u.importedAt} className="tabular" />,
      },
      {
        id: "users",
        accessorKey: "users",
        header: "Utilisateurs",
        meta: { align: "right", headerClassName: "hidden sm:table-cell", cellClassName: "hidden sm:table-cell" },
        cell: ({ row: { original: u } }) => formatNumber(u.users),
      },
      {
        id: "state",
        accessorFn: (u) => (u.inForce ? "En vigueur" : "Remplacé"),
        header: "État",
        cell: ({ row: { original: u } }) =>
          u.inForce ? (
            <Badge variant="secondary" className="font-normal">
              En vigueur
            </Badge>
          ) : (
            <span className="text-muted-foreground">Remplacé</span>
          ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Supprimer</span>,
        enableSorting: false,
        meta: { align: "right", headerClassName: "w-px" },
        cell: ({ row: { original: u } }) => <DeleteUpload upload={u} />,
      },
    ],
    [],
  );

  return (
    <DataTable
      columns={columns}
      data={uploads}
      getRowId={(u) => String(u.id)}
      getRowClassName={() => "group/row"}
      searchPlaceholder="Mois, fichier…"
      emptyMessage="Aucun import."
    />
  );
}

function DeleteUpload({ upload }: { upload: ObjectivesUpload }) {
  const name = upload.fileName ?? FILE_FALLBACK;
  return (
    <ConfirmAction
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          title="Supprimer"
          aria-label={`Supprimer ${name} (${formatMonth(upload.month)})`}
        >
          <Trash2 />
        </Button>
      }
      title="Supprimer cet import ?"
      description={
        <>
          {/* A file name has no space to wrap at. */}
          <span className="wrap-anywhere">
            « {name} », {formatMonth(upload.month)}.
          </span>{" "}
          {upload.inForce
            ? "Le mois reprendra les objectifs de l'import précédent, s'il y en a un."
            : "Cet import a été remplacé : les objectifs en vigueur ne changent pas."}
        </>
      }
      action={deleteObjectivesUploadAction.bind(null, upload.id)}
    />
  );
}
