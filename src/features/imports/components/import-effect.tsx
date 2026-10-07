import type { ImportStats } from "@/db/schema";
import { formatNumber } from "@/lib/format";

/** "7 nouvelles · 1 mise à jour · 5 inchangées · 1 retirée" */
export function ImportEffect({ stats }: { stats: ImportStats | null }) {
  if (!stats) return <span className="text-muted-foreground">—</span>;
  const parts = [
    [stats.inserted, "nouvelle", "nouvelles"],
    [stats.updated, "mise à jour", "mises à jour"],
    [stats.unchanged, "inchangée", "inchangées"],
    [stats.removed, "retirée", "retirées"],
    [stats.restored, "rétablie", "rétablies"],
  ] as const;
  const shown = parts.filter(([n], i) => n > 0 || i === 0);
  return (
    <span>
      {shown.map(([n, one, many], i) => (
        <span key={one}>
          {i > 0 && <span className="text-muted-foreground"> · </span>}
          <span className="font-medium tabular">{formatNumber(n)}</span> {n > 1 ? many : one}
        </span>
      ))}
    </span>
  );
}
