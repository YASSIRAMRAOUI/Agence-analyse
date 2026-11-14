"use client";

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type Cell,
  type Column,
  type ColumnDef,
  type FilterFn,
  type Row,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3, Search } from "lucide-react";
import { useState } from "react";
import { ExcelButton } from "@/components/excel-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ExcelRow } from "@/lib/excel";
import { formatNumber } from "@/lib/format";
import { stripAccents } from "@/lib/text";
import { cn } from "@/lib/utils";

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    /** Column name in menus and in the exported file. */
    label?: string;
    align?: "left" | "right" | "center";
    /** Value written to the exported file (defaults to the accessor value). */
    exportValue?: (row: TData) => string | number | Date | null | undefined;
    /** Value matched by the search box (defaults to the accessor value). */
    search?: (row: TData) => string | null | undefined;
    headerClassName?: string;
    cellClassName?: string;
  }
}

const normalize = (value: string) => stripAccents(value).toLowerCase();

const searchFilter: FilterFn<unknown> = (row, _columnId, query: string) => {
  const needle = normalize(query.trim());
  if (!needle) return true;
  const haystack = row
    .getAllCells()
    .map((cell) => {
      const meta = cell.column.columnDef.meta;
      const value = meta?.search ? meta.search(row.original) : cell.getValue();
      return value == null || typeof value === "object" ? "" : String(value);
    })
    .join(" ");
  return normalize(haystack).includes(needle);
};

export interface DataTableProps<TData> {
  /**
   * Cell renderers are called as plain functions (so that the elements they return keep
   * their state when the columns are rebuilt): hooks belong in the components they return.
   */
  columns: ColumnDef<TData, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  data: TData[];
  initialSorting?: SortingState;
  initialHidden?: string[];
  searchPlaceholder?: string;
  /** Extra controls on the toolbar row. */
  toolbar?: React.ReactNode;
  /** File name (without extension) of the Excel export; omit to hide the button. */
  exportName?: string;
  emptyMessage?: string;
  pageSize?: number;
  /** Rendered as the table footer (e.g. totals). */
  footer?: (rows: Row<TData>[]) => React.ReactNode;
  getRowClassName?: (row: TData) => string | undefined;
  /**
   * Identity of a row (e.g. its record id). Without it rows are identified by their position, and
   * what a row holds open (a dialog) moves to another record when rows are added, removed or reordered.
   */
  getRowId?: (row: TData) => string;
  /**
   * Identity of what the rows answer to (period, filters outside the table): the table goes back to its
   * first page when it changes, whereas a refresh of the same rows after an edit keeps the page.
   */
  resetKey?: string;
  /** Rendered between the toolbar and the table, with the rows left after searching (e.g. totals). */
  summary?: (rows: Row<TData>[]) => React.ReactNode;
  /** "report": grid lines, wrapping cells and small uppercase headers, like a Salesforce report. */
  variant?: "default" | "report";
  className?: string;
}

export function DataTable<TData>({
  columns,
  data,
  initialSorting = [],
  initialHidden = [],
  searchPlaceholder = "Rechercher…",
  toolbar,
  exportName,
  emptyMessage = "Aucun résultat.",
  pageSize = 25,
  footer,
  getRowClassName,
  getRowId,
  resetKey,
  summary,
  variant = "default",
  className,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() =>
    Object.fromEntries(initialHidden.map((id) => [id, false])),
  );
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize });
  const [seenResetKey, setSeenResetKey] = useState(resetKey);
  if (resetKey !== seenResetKey) {
    setSeenResetKey(resetKey);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
  }

  // TanStack Table memoizes internally; the React Compiler (not enabled here) would skip this component.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter, columnVisibility, pagination },
    getRowId,
    // Saving or deleting a row refreshes the data: the user stays on their page.
    autoResetPageIndex: false,
    onSortingChange: (updater) => {
      setSorting(updater);
      setPagination((p) => ({ ...p, pageIndex: 0 }));
    },
    onGlobalFilterChange: (value: string) => {
      setGlobalFilter(value);
      setPagination((p) => ({ ...p, pageIndex: 0 }));
    },
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: setPagination,
    globalFilterFn: searchFilter as FilterFn<TData>,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const filteredRows = table.getFilteredRowModel().rows;
  const report = variant === "report";
  const hasColumnFooters = table.getAllLeafColumns().some((c) => c.columnDef.footer);
  const pageCount = table.getPageCount();
  const lastPageIndex = Math.max(0, pageCount - 1);
  // Fewer rows than before (deletion, another period): fall back to the last page that exists.
  if (pagination.pageIndex > lastPageIndex) setPagination((p) => ({ ...p, pageIndex: lastPageIndex }));
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide() && c.columnDef.meta?.label);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={globalFilter}
            onChange={(e) => table.setGlobalFilter(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label="Rechercher dans le tableau"
            className="h-8 pl-8"
          />
        </div>
        {toolbar}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-muted-foreground tabular">
            {formatNumber(filteredRows.length)} ligne{filteredRows.length > 1 ? "s" : ""}
          </span>
          {hideable.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Columns3 data-icon="inline-start" /> Colonnes
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
                <DropdownMenuLabel>Colonnes affichées</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {hideable.map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    onCheckedChange={(v) => column.toggleVisibility(!!v)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    {column.columnDef.meta?.label}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {exportName && (
            <ExcelButton
              fileName={exportName}
              label="le tableau"
              // Filtered and sorted like the table, every page of it.
              sheet={() => ({ name: exportName, rows: exportRows(table.getVisibleLeafColumns(), table.getSortedRowModel().rows), stickyColumns: 1 })}
            />
          )}
        </div>
      </div>

      {summary?.(filteredRows)}

      <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader className={report ? undefined : "bg-muted/40"}>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => {
                  const meta = header.column.columnDef.meta;
                  return (
                    <TableHead
                      key={header.id}
                      className={cn(
                        report &&
                          "h-auto border-r py-2.5 align-bottom text-[11px] leading-snug font-medium tracking-wide whitespace-normal text-muted-foreground uppercase last:border-r-0 [&_button]:uppercase",
                        meta?.align === "right" && "text-right",
                        meta?.align === "center" && "text-center",
                        meta?.headerClassName,
                      )}
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <SortButton column={header.column} align={meta?.align}>
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </SortButton>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={table.getVisibleLeafColumns().length} className="h-24 text-center text-muted-foreground">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className={getRowClassName?.(row.original)}>
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta;
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          report && "border-r py-2.5 align-top whitespace-normal last:border-r-0",
                          meta?.align === "right" && "text-right tabular",
                          meta?.align === "center" && "text-center",
                          meta?.cellClassName,
                        )}
                      >
                        {renderCell(cell)}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
          {hasColumnFooters && filteredRows.length > 0 && (
            <TableFooter>
              {table.getFooterGroups().map((group) => (
                <TableRow key={group.id} className="hover:bg-transparent">
                  {group.headers.map((header) => {
                    const meta = header.column.columnDef.meta;
                    return (
                      <TableCell
                        key={header.id}
                        className={cn(
                          report && "border-r py-2.5 align-top whitespace-normal last:border-r-0",
                          meta?.align === "right" && "text-right tabular",
                          meta?.align === "center" && "text-center",
                        )}
                      >
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.footer, header.getContext())}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableFooter>
          )}
          {footer && filteredRows.length > 0 && <TableFooter>{footer(filteredRows)}</TableFooter>}
        </Table>
      </div>

      {pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            Lignes par page
            <Select value={String(pagination.pageSize)} onValueChange={(v) => table.setPageSize(Number(v))}>
              <SelectTrigger size="sm" className="w-20">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[25, 50, 100, 250].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="text-muted-foreground tabular">
            Page {pagination.pageIndex + 1} / {pageCount}
          </span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
              Précédente
            </Button>
            <Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
              Suivante
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Calls a cell renderer instead of mounting it as a component, so a rebuilt column keeps its cells mounted. */
function renderCell<TData>(cell: Cell<TData, unknown>): React.ReactNode {
  const renderer = cell.column.columnDef.cell;
  return typeof renderer === "function" ? renderer(cell.getContext()) : flexRender(renderer, cell.getContext());
}

function SortButton<TData>({
  column,
  align,
  children,
}: {
  column: Column<TData>;
  align?: "left" | "right" | "center";
  children: React.ReactNode;
}) {
  const sorted = column.getIsSorted();
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      className={cn(
        "group/sort -mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-muted hover:text-foreground",
        align === "right" && "flex-row-reverse text-right",
      )}
    >
      {children}
      <Icon
        className={cn("size-3.5 shrink-0", !sorted && "opacity-0 group-hover/sort:opacity-50 group-focus-visible/sort:opacity-50")}
        aria-hidden
      />
    </button>
  );
}

/** The visible columns of the filtered rows, as a sheet: the labels of the columns, then one line per row. */
function exportRows<TData>(columns: Column<TData>[], rows: Row<TData>[]): ExcelRow[] {
  const exported = columns.filter((c) => c.columnDef.meta?.label);
  return [
    exported.map((c) => c.columnDef.meta!.label!),
    ...rows.map((row) =>
      exported.map((c) => {
        const meta = c.columnDef.meta!;
        const value: unknown = meta.exportValue ? meta.exportValue(row.original) : row.getValue(c.id);
        if (value == null || typeof value === "number" || typeof value === "string" || value instanceof Date) return value;
        return typeof value === "boolean" ? (value ? "oui" : "non") : String(value);
      }),
    ),
  ];
}
