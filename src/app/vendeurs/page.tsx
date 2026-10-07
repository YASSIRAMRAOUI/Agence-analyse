import type { Metadata } from "next";
import { Suspense } from "react";
import { Users } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { RangeFilter } from "@/components/filters/range-filter";
import { Delta } from "@/components/kpi/delta";
import { StatTile } from "@/components/kpi/stat-tile";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { getRequestDb } from "@/db/request";
import { coveredIn, getCoveredDays } from "@/features/orders/queries";
import { SellersTable } from "@/features/sellers/components/sellers-table";
import { getSellerPeriodStats } from "@/features/sellers/queries";
import { previousPeriod } from "@/lib/dates";
import { formatDecimal, formatNumber, formatRange, relativeChange } from "@/lib/format";
import { rangeQuery, resolveRange, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Vendeurs" };

export default function SellersPage({ searchParams }: PageProps<"/vendeurs">) {
  return (
    <>
      <PageHeader title="Vendeurs" description="Commandes créées par chaque vendeur (colonne « Créé par » du rapport)." />
      <Suspense fallback={<TableSkeleton tiles={3} />}>
        <Sellers searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Sellers({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = await getRequestDb();
  const covered = await getCoveredDays(db);
  if (covered.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="Aucun vendeur pour l'instant"
        description="Les vendeurs apparaissent automatiquement à l'import des exports de commandes."
        action={{ label: "Importer un fichier", href: "/imports" }}
      />
    );
  }
  const resolved = resolveRange(params, covered[covered.length - 1], "month");
  const { range, preset } = resolved;
  const previous = previousPeriod(range);
  const rows = await getSellerPeriodStats(db, range);
  const coveredDays = coveredIn(covered, range).length;
  const previousCovered = coveredIn(covered, previous).length > 0;
  const active = rows.filter((r) => r.orders > 0);
  const previousActive = rows.filter((r) => r.previousOrders > 0).length;
  const orders = active.reduce((s, r) => s + r.orders, 0);

  return (
    <PendingNavigationProvider>
      <RangeFilter params={params} range={range} preset={preset} coveredDays={coveredDays} />
      <PendingFrame>
        <section className="grid gap-4 sm:grid-cols-3">
          <StatTile
            label="Vendeurs actifs"
            value={formatNumber(active.length)}
            deltas={
              previousCovered && (
                <Delta change={relativeChange(active.length, previousActive)} reference={`vs ${formatRange(previous.from, previous.to)}`} />
              )
            }
          />
          <StatTile label="Commandes par vendeur actif" value={active.length ? formatDecimal(orders / active.length) : "—"} />
          <StatTile
            label="Vendeurs sans commande"
            value={formatNumber(rows.length - active.length)}
            hint="ayant déjà vendu avant la période"
          />
        </section>
        <SellersTable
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
