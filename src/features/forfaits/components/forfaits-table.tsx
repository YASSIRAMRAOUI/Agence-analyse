"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { ConfirmAction } from "@/components/crud/confirm-action";
import { NativeSelect } from "@/components/crud/fields";
import { DataTable } from "@/components/data-table/data-table";
import { Button } from "@/components/ui/button";
import { removeForfaitAction } from "../actions";
import type { ForfaitRow } from "../service";
import { ForfaitDialog } from "./forfait-dialog";
import type { OfferChoice } from "./offer-choices";

/** The forfaits list, in the order it is given (offer, forfait, designation), filtered by offer. */
export function ForfaitsTable({ rows, offers }: { rows: ForfaitRow[]; offers: OfferChoice[] }) {
  const [selected, setSelected] = useState("");
  // An offer leaves the list with its last line: the filter then falls back to all of them.
  const offerId = offers.some((o) => String(o.id) === selected) ? Number(selected) : null;
  const data = useMemo(() => (offerId == null ? rows : rows.filter((r) => r.typeId === offerId)), [rows, offerId]);

  const columns = useMemo<ColumnDef<ForfaitRow>[]>(
    () => [
      {
        accessorKey: "designation",
        header: "Désignation",
        enableHiding: false,
        meta: { label: "Désignation", cellClassName: "min-w-28 font-medium whitespace-normal" },
      },
      {
        accessorKey: "type",
        header: "Offre",
        // Sort icons would not leave room for the designation on a phone; the filter does the job.
        enableSorting: false,
        enableHiding: false,
        meta: { label: "Offre" },
      },
      {
        id: "plan",
        accessorFn: (r) => r.plan ?? "",
        header: "Forfait",
        enableSorting: false,
        enableHiding: false,
        meta: { label: "Forfait", cellClassName: "whitespace-normal" },
        cell: ({ row: { original: r } }) => r.plan ?? <span className="text-muted-foreground">—</span>,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        enableSorting: false,
        enableHiding: false,
        // No wider than its two buttons, whose own padding spaces them from the edges.
        meta: { align: "right", headerClassName: "w-px px-0", cellClassName: "py-1 pr-1 pl-0" },
        cell: ({ row: { original: r } }) => <RowActions forfait={r} offers={offers} />,
      },
    ],
    [offers],
  );

  return (
    <DataTable
      columns={columns}
      data={data}
      getRowId={(r) => String(r.id)}
      resetKey={String(offerId ?? "")}
      pageSize={50}
      exportName="forfaits"
      toolbar={
        <NativeSelect value={offerId ?? ""} onChange={(event) => setSelected(event.target.value)} aria-label="Offre" className="w-40">
          <option value="">Toutes les offres</option>
          {offers.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </NativeSelect>
      }
    />
  );
}

function RowActions({ forfait, offers }: { forfait: ForfaitRow; offers: OfferChoice[] }) {
  return (
    <div className="flex justify-end gap-1">
      <ForfaitDialog
        forfait={forfait}
        offers={offers}
        trigger={
          <Button variant="ghost" size="icon-sm" title="Modifier" aria-label={`Modifier ${forfait.designation}`}>
            <Pencil />
          </Button>
        }
      />
      <ConfirmAction
        title={`Supprimer « ${forfait.designation} » ?`}
        description="Les commandes de cette offre ne seront plus comptées."
        action={() => removeForfaitAction(forfait.id)}
        trigger={
          <Button variant="ghost" size="icon-sm" title="Supprimer" aria-label={`Supprimer ${forfait.designation}`}>
            <Trash2 />
          </Button>
        }
      />
    </div>
  );
}
