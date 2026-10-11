import { PINNED } from "@/components/data-table/pinned";
import { TableCell } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

/** An offer (type de forfait) shown as a column. */
export interface OfferColumn {
  id: number;
  name: string;
}

/**
 * First cell of a body row (rows are `group/row`), pinned while the offers
 * scroll sideways. Opaque, so it repeats the tint its row takes when hovered
 * or expanded.
 */
export const PINNED_CELL = `${PINNED} bg-card transition-colors group-hover/row:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))] group-has-aria-expanded/row:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))]`;

/** Name written in a pinned cell: wraps on a phone, where the column must stay narrow. */
export const PINNED_TEXT = "max-w-36 whitespace-normal sm:max-w-none sm:whitespace-nowrap";

export const NUMERIC = "px-3 text-right tabular";

function Count({ value, className }: { value: number; className?: string }) {
  return <TableCell className={cn(NUMERIC, value === 0 && "text-muted-foreground", className)}>{formatNumber(value)}</TableCell>;
}

/** Sales of a line under the offer columns, then their total. */
export function SalesCells({
  line,
  types,
  showTotal,
}: {
  line: { byType: Record<number, number>; total: number };
  types: OfferColumn[];
  showTotal: boolean;
}) {
  return (
    <>
      {types.map((type) => (
        <Count key={type.id} value={line.byType[type.id] ?? 0} />
      ))}
      {showTotal && <Count value={line.total} className="font-medium" />}
    </>
  );
}
