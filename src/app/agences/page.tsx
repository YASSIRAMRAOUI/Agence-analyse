import type { Metadata } from "next";
import { Suspense } from "react";
import { Store } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { RangeFilter } from "@/components/filters/range-filter";
import { Delta } from "@/components/kpi/delta";
import { StatTile } from "@/components/kpi/stat-tile";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { getRequestDb } from "@/db/request";
import { AgenciesTable } from "@/features/agencies/components/agencies-table";
import { getAgencyPeriodStats } from "@/features/agencies/queries";
import { coveredIn, getCoveredDays } from "@/features/orders/queries";
import { previousPeriod } from "@/lib/dates";
import { formatDecimal, formatNumber, formatRange, relativeChange } from "@/lib/format";
import { rangeQuery, resolveRange, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Agences" };

export default function AgenciesPage({ searchParams }: PageProps<"/agences">) {
  return (
    <>
      <PageHeader title="Agences" description="Activité et progression de chaque agence sur la période choisie." />
      <Suspense fallback={<TableSkeleton />}>
        <Agencies searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Agencies({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = await getRequestDb();
  const covered = await getCoveredDays(db);
  if (covered.length === 0) {
    return (
      <EmptyState
        icon={Store}
        title="Aucune agence pour l'instant"
        description="Les agences apparaissent automatiquement à l'import des exports de commandes."
        action={{ label: "Importer un fichier", href: "/imports" }}
      />
    );
  }

  const { range, preset } = resolveRange(params, covered[covered.length - 1], "month");
  const previous = previousPeriod(range);
  const rows = await getAgencyPeriodStats(db, range, covered);
  const coveredDays = coveredIn(covered, range).length;
  const previousCovered = coveredIn(covered, previous).length > 0;

  const tracked = rows.filter((r) => r.isActive);
  const active = rows.filter((r) => r.orders > 0);
  const idle = tracked.filter((r) => r.orders === 0);
  const totalOrders = rows.reduce((s, r) => s + r.orders, 0);
  const previousOrders = rows.reduce((s, r) => s + r.previousOrders, 0);
  const previousActive = rows.filter((r) => r.previousOrders > 0).length;
  const reference = `vs ${formatRange(previous.from, previous.to)}`;

  return (
    <PendingNavigationProvider>
      <RangeFilter params={params} range={range} preset={preset} coveredDays={coveredDays} />
      <PendingFrame>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            label="Agences actives"
            value={formatNumber(active.length)}
            hint={`sur ${formatNumber(tracked.length)} agences suivies`}
            deltas={previousCovered && <Delta change={relativeChange(active.length, previousActive)} reference={reference} />}
          />
          <StatTile
            label="Commandes"
            value={formatNumber(totalOrders)}
            deltas={previousCovered && <Delta change={relativeChange(totalOrders, previousOrders)} reference={reference} />}
          />
          <StatTile
            label="Commandes par agence active"
            value={active.length ? formatDecimal(totalOrders / active.length) : "—"}
            hint={coveredDays ? `${formatDecimal(totalOrders / coveredDays)} commandes par jour au total` : undefined}
          />
          <StatTile
            label="Agences sans commande"
            value={formatNumber(idle.length)}
            hint="agences suivies, sur la période"
          />
        </section>
        <AgenciesTable
          rows={rows}
          range={range}
          coveredDays={coveredDays}
          compareWithPrevious={previousCovered}
          rangeQuery={rangeQuery({ range, preset })}
        />
      </PendingFrame>
    </PendingNavigationProvider>
  );
}
