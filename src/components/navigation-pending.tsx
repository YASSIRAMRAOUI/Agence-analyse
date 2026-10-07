"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useTransition } from "react";
import { cn } from "@/lib/utils";

interface PendingNavigation {
  isPending: boolean;
  navigate: (href: string) => void;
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
  const navigate = (href: string) => startTransition(() => router.push(href, { scroll: false }));
  return <PendingNavigationContext value={{ isPending, navigate }}>{children}</PendingNavigationContext>;
}

export function usePendingNavigation(): PendingNavigation {
  const context = useContext(PendingNavigationContext);
  const router = useRouter();
  return context ?? { isPending: false, navigate: (href) => router.push(href, { scroll: false }) };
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
