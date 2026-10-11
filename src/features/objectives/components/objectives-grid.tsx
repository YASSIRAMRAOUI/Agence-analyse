import { PINNED, PINNED_HALF_TINT, PINNED_HEAD_TINT } from "@/components/data-table/pinned";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCount } from "@/features/tracking/display";
import { cn } from "@/lib/utils";

export interface ObjectivesGridRow {
  key: string | number;
  agency: string | null;
  seller: string;
  /** The upload being previewed creates this user. */
  isNew?: boolean;
  /** One value per column. */
  values: (number | null)[];
}

/**
 * Objectives of a month: one line per user, one column per objective. The
 * user stays in view while the objectives scroll sideways; on a phone their
 * agency moves under their name.
 */
export function ObjectivesGrid({
  columns,
  rows,
  totals,
}: {
  /** Objective names. */
  columns: string[];
  rows: ObjectivesGridRow[];
  /** Adds a « Total » line. */
  totals?: (number | null)[];
}) {
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            <TableHead className="hidden sm:table-cell">Agence</TableHead>
            <TableHead className={cn(PINNED, PINNED_HEAD_TINT)}>Utilisateur</TableHead>
            {columns.map((name) => (
              <TableHead key={name} className="text-right">
                {name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key} className="group/row">
              <TableCell className="hidden text-muted-foreground sm:table-cell">{row.agency ?? "—"}</TableCell>
              <TableCell
                className={cn(PINNED, "bg-card transition-colors group-hover/row:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))]")}
              >
                <div className="flex items-center gap-2">
                  {/* A long name must leave room for the objectives next to it on a phone. */}
                  <span className="max-w-40 truncate sm:max-w-none" title={row.seller}>
                    {row.seller}
                  </span>
                  {row.isNew && (
                    <Badge variant="outline" className="font-normal text-muted-foreground">
                      Nouveau
                    </Badge>
                  )}
                </div>
                {row.agency && <div className="text-xs text-muted-foreground sm:hidden">{row.agency}</div>}
              </TableCell>
              {row.values.map((value, i) => (
                <TableCell key={columns[i]} className={cn("text-right tabular", value == null && "text-muted-foreground")}>
                  {formatCount(value)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        {totals && (
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell className="hidden sm:table-cell" />
              <TableCell className={cn(PINNED, PINNED_HALF_TINT)}>Total</TableCell>
              {totals.map((value, i) => (
                <TableCell key={columns[i]} className="text-right tabular">
                  {formatCount(value)}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}
