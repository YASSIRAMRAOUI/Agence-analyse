import { Skeleton } from "@/components/ui/skeleton";

export function TableSkeleton({ tiles = 4 }: { tiles?: number }) {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <Skeleton className="h-8 w-full max-w-3xl" />
      {tiles > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: tiles }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      )}
      <Skeleton className="h-96 rounded-xl" />
    </div>
  );
}
