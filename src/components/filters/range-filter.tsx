"use client";

import { CalendarRange } from "lucide-react";
import { useState } from "react";
import { usePendingNavigation } from "@/components/navigation-pending";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatRange } from "@/lib/format";
import { RANGE_PRESETS, withParams, type RangePreset, type SearchParams } from "@/lib/search-params";
import type { DateRange } from "@/lib/dates";

/** Date range selector: presets first, custom dates after. Writes `range` or `from`/`to` to the URL. */
export function RangeFilter({
  params,
  range,
  preset,
  coveredDays,
  children,
}: {
  params: SearchParams;
  range: DateRange;
  preset: RangePreset | null;
  /** Days with data in the range, shown next to the dates. */
  coveredDays: number;
  /** Extra filters rendered on the same row. */
  children?: React.ReactNode;
}) {
  const { navigate } = usePendingNavigation();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={preset ?? ""}
        onValueChange={(value) => {
          if (value) navigate(withParams(params, { range: value, from: null, to: null, page: null }));
        }}
        aria-label="Période"
      >
        {RANGE_PRESETS.map((p) => (
          <ToggleGroupItem key={p.key} value={p.key} className="px-2.5">
            {p.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <CustomRange key={`${range.from}|${range.to}`} params={params} range={range} />
      {children}
      <span className="ml-auto text-xs text-muted-foreground">
        {formatRange(range.from, range.to)} · {coveredDays} jour{coveredDays > 1 ? "s" : ""} avec données
      </span>
    </div>
  );
}

/** Keyed on the applied range so that it resets when a preset is chosen. */
function CustomRange({ params, range }: { params: SearchParams; range: DateRange }) {
  const { navigate } = usePendingNavigation();
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const dirty = from !== range.from || to !== range.to;
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (from && to) navigate(withParams(params, { from, to, range: null, page: null }));
      }}
    >
      <CalendarRange className="size-4 text-muted-foreground" aria-hidden />
      <Input
        type="date"
        aria-label="Du"
        value={from}
        max={to}
        onChange={(e) => setFrom(e.target.value)}
        className="h-8 w-[9.5rem]"
      />
      <span className="text-muted-foreground">→</span>
      <Input
        type="date"
        aria-label="Au"
        value={to}
        min={from}
        onChange={(e) => setTo(e.target.value)}
        className="h-8 w-[9.5rem]"
      />
      <Button type="submit" size="sm" variant={dirty ? "default" : "outline"} disabled={!dirty}>
        Appliquer
      </Button>
    </form>
  );
}
