import { formatMoney, formatNumber } from "@/lib/format";

export interface BreakdownItem {
  label: string;
  orders: number;
  amountCents: number;
}

/**
 * Horizontal bars for nominal categories: one series, one colour, sorted by
 * value, value at the bar tip. Categories beyond `limit` fold into "Autres".
 */
export function BreakdownBars({ items, limit = 8, empty = "Aucune donnée." }: { items: BreakdownItem[]; limit?: number; empty?: string }) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  const sorted = [...items].sort((a, b) => b.orders - a.orders);
  const shown = sorted.slice(0, limit);
  const rest = sorted.slice(limit);
  if (rest.length > 0) {
    shown.push({
      label: `Autres (${rest.length})`,
      orders: rest.reduce((s, i) => s + i.orders, 0),
      amountCents: rest.reduce((s, i) => s + i.amountCents, 0),
    });
  }
  const max = Math.max(...shown.map((i) => i.orders), 1);
  const total = shown.reduce((s, i) => s + i.orders, 0);
  return (
    <ul className="grid gap-2.5">
      {shown.map((item) => (
        <li
          key={item.label}
          className="grid gap-1"
          title={`${item.label} : ${formatNumber(item.orders)} commandes · ${formatMoney(item.amountCents, { round: true })}`}
        >
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{item.label}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular">{Math.round((item.orders / total) * 100)} %</span>
          </div>
          <div className="flex items-center gap-2">
            <div
              className="h-3 min-w-1 rounded-r-[4px]"
              style={{
                // The value label sits right after the bar's end, within the row.
                width: `calc((100% - 3.5rem) * ${item.orders / max})`,
                background: item.label.startsWith("Autres (") ? "var(--chart-muted)" : "var(--chart-1)",
              }}
            />
            <span className="shrink-0 text-xs font-medium tabular">{formatNumber(item.orders)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
