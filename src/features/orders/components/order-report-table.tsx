"use client";

import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, X } from "lucide-react";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { Badge } from "@/components/ui/badge";
import { ORDER_COLUMNS as L } from "@/features/orders/columns";
import type { OrderReportRow } from "@/features/orders/report-rows";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";

/** Salesforce prints "-" for an empty value. */
const orDash = (value: string | null) => value ?? <span className="text-muted-foreground">-</span>;

/**
 * Orders laid out like the Salesforce report « Commandes Distributeur »:
 * same columns, order and headers, totals above and a « total général » row.
 */
export function OrderReportTable({
  rows,
  exportName,
  hiddenColumns = [],
  pageSize = 100,
  emptyMessage = "Aucune commande pour ces critères.",
}: {
  rows: OrderReportRow[];
  exportName: string;
  /** Column ids hidden at first (they stay available in « Colonnes »). */
  hiddenColumns?: string[];
  pageSize?: number;
  emptyMessage?: string;
}) {
  const columns = useMemo<ColumnDef<OrderReportRow>[]>(
    () => [
      {
        id: "orderNumber",
        accessorKey: "orderNumber",
        header: L.orderNumber,
        meta: { label: L.orderNumber, headerClassName: "min-w-[6.5rem]" },
        cell: ({ row: { original: o } }) => (
          <div className="flex flex-col items-start gap-1">
            <RecordLink href={o.orderUrl} title="Ouvrir la commande dans Salesforce">
              {o.orderNumber}
            </RecordLink>
            {o.removed && (
              <Badge variant="outline" className="h-4 px-1.5 text-[10px] text-muted-foreground" title="Absente du dernier export de sa journée">
                Retirée
              </Badge>
            )}
          </div>
        ),
        footer: ({ table }) => {
          const all = table.getFilteredRowModel().rows.map((r) => r.original);
          const removed = all.filter((o) => o.removed).length;
          return (
            <span className="font-medium">
              Total général ({formatNumber(all.length - removed)} enregistrement{all.length - removed > 1 ? "s" : ""})
              {removed > 0 && <span className="block text-xs font-normal text-muted-foreground">{removed} retirée(s) non comptée(s)</span>}
            </span>
          );
        },
      },
      {
        id: "icc",
        accessorKey: "icc",
        header: L.icc,
        meta: { label: L.icc, headerClassName: "min-w-[10rem]", cellClassName: "tabular whitespace-nowrap" },
      },
      {
        id: "lineNumber",
        accessorKey: "lineNumber",
        header: L.lineNumber,
        meta: { label: L.lineNumber, headerClassName: "min-w-[7rem]", cellClassName: "tabular whitespace-nowrap" },
      },
      {
        id: "customer",
        accessorKey: "customerName",
        header: L.customer,
        meta: { label: L.customer, headerClassName: "min-w-[7.5rem]" },
        cell: ({ row: { original: o } }) => (
          <RecordLink href={o.customerUrl} title="Ouvrir le compte client dans Salesforce">
            {o.customerName}
          </RecordLink>
        ),
      },
      { id: "orderType", accessorKey: "orderType", header: L.orderType, meta: { label: L.orderType, headerClassName: "min-w-[6.5rem]" } },
      {
        id: "withPortability",
        accessorKey: "withPortability",
        header: L.withPortability,
        meta: {
          label: L.withPortability,
          headerClassName: "min-w-[6rem]",
          csv: (o) => (o.withPortability == null ? "" : o.withPortability ? "vrai" : "faux"),
        },
        cell: ({ getValue }) => {
          const value = getValue<boolean | null>();
          if (value == null) return null;
          return value ? (
            <Check className="size-4" aria-label="Oui" />
          ) : (
            <X className="size-4 text-muted-foreground" aria-label="Non" />
          );
        },
        footer: ({ table }) =>
          formatNumber(table.getFilteredRowModel().rows.filter((r) => !r.original.removed && r.original.withPortability).length),
      },
      {
        id: "agency",
        accessorKey: "agencyLabel",
        header: L.agency,
        meta: { label: L.agency, headerClassName: "min-w-[8rem]" },
        cell: ({ row: { original: o } }) =>
          o.agencyId ? (
            <Link href={`/agences/${o.agencyId}`} className="text-link hover:underline" title="Voir l'agence">
              {o.agencyLabel}
            </Link>
          ) : (
            o.agencyLabel
          ),
      },
      { id: "offer", accessorKey: "offer", header: L.offer, meta: { label: L.offer, headerClassName: "min-w-[6.5rem]" } },
      {
        id: "subscriptionOffer",
        accessorKey: "subscriptionOffer",
        header: L.subscriptionOffer,
        meta: { label: L.subscriptionOffer, headerClassName: "min-w-[7.5rem]" },
      },
      { id: "offerFamily", accessorKey: "offerFamily", header: L.offerFamily, meta: { label: L.offerFamily, headerClassName: "min-w-[9rem]" } },
      { id: "offerType", accessorKey: "offerType", header: L.offerType, meta: { label: L.offerType, headerClassName: "min-w-[7rem]" } },
      { id: "status", accessorKey: "status", header: L.status, meta: { label: L.status, headerClassName: "min-w-[5.5rem]" } },
      {
        id: "startDate",
        accessorKey: "startDate",
        header: L.startDate,
        meta: { label: L.startDate, align: "right", headerClassName: "min-w-[6.5rem]", cellClassName: "whitespace-nowrap", csv: (o) => formatDate(o.startDate) },
        cell: ({ getValue }) => formatDate(getValue<string>()),
      },
      {
        id: "paymentMode",
        accessorKey: "paymentMode",
        header: L.paymentMode,
        meta: { label: L.paymentMode, headerClassName: "min-w-[6rem]" },
        cell: ({ getValue }) => orDash(getValue<string | null>()),
      },
      {
        id: "transactionCode",
        accessorKey: "transactionCode",
        header: L.transactionCode,
        meta: { label: L.transactionCode, headerClassName: "min-w-[6.5rem]" },
        cell: ({ getValue }) => orDash(getValue<string | null>()),
      },
      {
        id: "amount",
        accessorKey: "amountCents",
        header: L.amount,
        meta: {
          label: L.amount,
          align: "right",
          headerClassName: "min-w-[6.5rem]",
          cellClassName: "whitespace-nowrap",
          csv: (o) => (o.amountCents == null ? null : o.amountCents / 100),
        },
        cell: ({ getValue }) => formatMoney(getValue<number | null>()),
        footer: ({ table }) => (
          <span className="font-medium whitespace-nowrap">
            {formatMoney(
              table
                .getFilteredRowModel()
                .rows.reduce((sum, r) => sum + (r.original.removed ? 0 : (r.original.amountCents ?? 0)), 0),
            )}
          </span>
        ),
      },
      { id: "createdBy", accessorKey: "createdBy", header: L.createdBy, meta: { label: L.createdBy, headerClassName: "min-w-[7.5rem]" } },
      {
        id: "migrationType",
        accessorKey: "migrationType",
        header: L.migrationType,
        meta: { label: L.migrationType, headerClassName: "min-w-[9rem]" },
        cell: ({ getValue }) => orDash(getValue<string | null>()),
      },
    ],
    [],
  );

  return (
    <DataTable
      variant="report"
      columns={columns}
      data={rows}
      initialSorting={[{ id: "startDate", desc: true }]}
      initialHidden={hiddenColumns}
      searchPlaceholder="Rechercher dans le rapport…"
      exportName={exportName}
      emptyMessage={emptyMessage}
      pageSize={pageSize}
      getRowClassName={(o) => (o.removed ? "opacity-60" : undefined)}
      summary={(filtered) => {
        const live = filtered.map((r) => r.original).filter((o) => !o.removed);
        return (
          <dl className="flex flex-wrap gap-x-10 gap-y-3 border-b pb-3">
            <SummaryItem label="Nombre total d'enregistrements" value={formatNumber(live.length)} />
            <SummaryItem label="Total : Avec portabilité" value={formatNumber(live.filter((o) => o.withPortability).length)} />
            <SummaryItem label="Total : Total Montant" value={formatMoney(live.reduce((sum, o) => sum + (o.amountCents ?? 0), 0))} />
          </dl>
        );
      }}
    />
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg">{value}</dd>
    </div>
  );
}

function RecordLink({ href, title, children }: { href: string | null; title: string; children: React.ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noreferrer" title={title} className="text-link hover:underline">
      {children}
    </a>
  );
}
