"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePendingNavigation } from "@/components/navigation-pending";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Moves between days that have data; the date input allows jumping anywhere. */
export function DayNavigator({
  day,
  previousDay,
  nextDay,
  latestDay,
}: {
  day: string;
  previousDay: string | null;
  nextDay: string | null;
  latestDay: string;
}) {
  const { navigate } = usePendingNavigation();
  const go = (target: string) => navigate(target === latestDay ? "/" : `/?day=${target}`);
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        disabled={!previousDay}
        onClick={() => previousDay && go(previousDay)}
        aria-label="Jour précédent avec données"
      >
        <ChevronLeft />
      </Button>
      <Input
        type="date"
        value={day}
        max={latestDay}
        onChange={(e) => e.target.value && go(e.target.value)}
        aria-label="Jour affiché"
        className="h-8 w-[9.5rem]"
      />
      <Button
        variant="outline"
        size="icon"
        disabled={!nextDay}
        onClick={() => nextDay && go(nextDay)}
        aria-label="Jour suivant avec données"
      >
        <ChevronRight />
      </Button>
      {day !== latestDay && (
        <Button variant="ghost" size="sm" onClick={() => go(latestDay)}>
          Dernier jour
        </Button>
      )}
    </div>
  );
}
