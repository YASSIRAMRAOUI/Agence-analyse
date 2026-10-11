"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { NativeSelect } from "@/components/crud/fields";
import { useChosen, usePendingNavigation } from "@/components/navigation-pending";
import { Button } from "@/components/ui/button";
import { formatMonth } from "@/lib/format";
import type { SearchParams } from "@/lib/search-params";

/** Month selector: writes `?mois=YYYY-MM` to the URL, keeping the other filters. */
export function MonthNav({
  month,
  months,
  params,
}: {
  /** First day of the displayed month. */
  month: string;
  /** Months that can be shown (first days), most recent first. */
  months: string[];
  params: SearchParams;
}) {
  const { setParams } = usePendingNavigation();
  const [shown, setShown] = useChosen(month);
  const go = (target: string) => {
    setShown(target);
    setParams(params, { mois: target.slice(0, 7) });
  };
  const list = months.includes(month) ? months : [month, ...months].sort().reverse();
  const index = list.indexOf(shown);
  const older = list[index + 1];
  const newer = index > 0 ? list[index - 1] : undefined;
  const label = (m: string) => formatMonth(m).replace(/^./, (c) => c.toUpperCase());

  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon-sm" disabled={!older} onClick={() => older && go(older)} aria-label="Mois précédent">
        <ChevronLeft />
      </Button>
      <NativeSelect value={shown} onChange={(e) => go(e.target.value)} aria-label="Mois affiché" className="w-40">
        {list.map((m) => (
          <option key={m} value={m}>
            {label(m)}
          </option>
        ))}
      </NativeSelect>
      <Button variant="outline" size="icon-sm" disabled={!newer} onClick={() => newer && go(newer)} aria-label="Mois suivant">
        <ChevronRight />
      </Button>
    </div>
  );
}
