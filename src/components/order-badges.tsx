import { CircleCheck, CircleSlash, Clock3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Order status with its reserved status colour, always with an icon and a label. */
export function OrderStatusBadge({ status, removed }: { status: string | null; removed?: boolean }) {
  if (removed) {
    return (
      <Badge variant="outline" className="text-muted-foreground" title="Absente du dernier export de sa journée">
        <CircleSlash /> Retirée
      </Badge>
    );
  }
  if (!status) return <span className="text-muted-foreground">—</span>;
  const activated = /^activ[ée]e$/i.test(status);
  const pending = /^activation$/i.test(status);
  return (
    <Badge variant="outline" className="font-normal">
      {activated && <CircleCheck className="text-status-good" />}
      {pending && <Clock3 className="text-status-warning" />}
      {pending ? "En activation" : status}
    </Badge>
  );
}

/** Colour of each order type: categorical slots in a fixed order (Acquisition = 1, Migration = 2). */
export const ORDER_TYPE_COLORS: Record<string, string> = {
  Acquisition: "var(--chart-1)",
  Migration: "var(--chart-2)",
};

export function OrderTypeLabel({ type, className }: { type: string | null; className?: string }) {
  if (!type) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ background: ORDER_TYPE_COLORS[type] ?? "var(--chart-muted)" }}
        aria-hidden
      />
      {type}
    </span>
  );
}
