"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState, useTransition } from "react";
import { mergeParams, toQuery, type ParamChanges, type SearchParams } from "@/lib/search-params";
import { cn } from "@/lib/utils";

interface PendingNavigation {
  isPending: boolean;
  navigate: (href: string) => void;
  /**
   * Changes some filters of the URL. `params` are those of the page displayed; a change made while a
   * previous one is still loading builds on it instead of discarding it.
   */
  setParams: (params: SearchParams, changes: ParamChanges) => void;
}

const PendingNavigationContext = createContext<PendingNavigation | null>(null);

/**
 * Filters navigate through this provider so the content below keeps its
 * previous render (dimmed) while the new data loads, instead of flashing a
 * skeleton.
 */
export function PendingNavigationProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  /** The filters asked for, until the page that has them arrives (it comes with new `params`). */
  const asked = useRef<{ from: SearchParams; params: Record<string, string> } | null>(null);
  const navigate = (href: string) => startTransition(() => router.push(href, { scroll: false }));
  const setParams = (params: SearchParams, changes: ParamChanges) => {
    const next = mergeParams(asked.current?.from === params ? asked.current.params : params, changes);
    asked.current = { from: params, params: next };
    navigate(toQuery(next));
  };
  return <PendingNavigationContext value={{ isPending, navigate, setParams }}>{children}</PendingNavigationContext>;
}

export function usePendingNavigation(): PendingNavigation {
  const context = useContext(PendingNavigationContext);
  const router = useRouter();
  if (context) return context;
  const navigate = (href: string) => router.push(href, { scroll: false });
  return { isPending: false, navigate, setParams: (params, changes) => navigate(toQuery(mergeParams(params, changes))) };
}

/**
 * Value of a filter control: what the user just chose while the page that
 * answers it loads, then what the page says. Without it the control would
 * snap back to the previous value during the navigation.
 */
export function useChosen<T>(current: T): [T, (value: T) => void] {
  const [chosen, setChosen] = useState<{ over: T; value: T } | null>(null);
  return [chosen && Object.is(chosen.over, current) ? chosen.value : current, (value) => setChosen({ over: current, value })];
}

export function PendingFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  const { isPending } = usePendingNavigation();
  return (
    <div
      aria-busy={isPending}
      className={cn("flex flex-col gap-6 transition-opacity", isPending && "pointer-events-none opacity-60", className)}
    >
      {children}
    </div>
  );
}
