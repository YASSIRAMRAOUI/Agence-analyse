"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { PINNED, PINNED_HALF_TINT } from "@/components/data-table/pinned";
import { Button } from "@/components/ui/button";
import { TableCell } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Pinned first cell of a plain row: opaque, and tinted with its row on hover. */
const PINNED_PLAIN = "bg-card transition-colors group-hover/row:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))]";
const NAME = "block max-w-[8.5rem] truncate sm:max-w-[18rem]";

/** Which agencies of a table are unfolded. */
export function useExpanded() {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return { open, toggle };
}

/** First cell of an agency row: the button that unfolds its people, then its name. Its row needs `group/row`. */
export function GroupCell({
  name,
  open,
  expandable,
  onToggle,
  className,
}: {
  name: string;
  open: boolean;
  /** False when the agency has nobody to show. */
  expandable: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <TableCell className={cn(PINNED, open ? PINNED_HALF_TINT : PINNED_PLAIN, className)}>
      <div className="flex items-center gap-1.5">
        <Button
          variant="ghost"
          size="icon-xs"
          disabled={!expandable}
          aria-expanded={expandable ? open : undefined}
          aria-label={`${open ? "Masquer" : "Afficher"} les utilisateurs de ${name}`}
          onClick={(event) => {
            // The row toggles too: one click must not count twice.
            event.stopPropagation();
            onToggle();
          }}
        >
          <ChevronRight className={cn("transition-transform", open && "rotate-90")} />
        </Button>
        <span className={NAME} title={name}>
          {name}
        </span>
      </div>
    </TableCell>
  );
}

/** First cell of a line under an agency (a person, the total): aligned with the agency names. */
export function ChildCell({ name, note, tint = false, className }: { name: string; note?: string | null; tint?: boolean; className?: string }) {
  return (
    <TableCell className={cn(PINNED, tint ? PINNED_HALF_TINT : PINNED_PLAIN, "pl-[2.375rem]", className)}>
      <span className="flex items-baseline gap-1.5">
        <span className={NAME} title={name}>
          {name}
        </span>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </span>
    </TableCell>
  );
}
