import type { Metadata } from "next";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { ClipboardList, Info } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { RangeFilter } from "@/components/filters/range-filter";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getRequestDb } from "@/db/request";
import { sellers } from "@/db/schema";
import { getAgencyOptions } from "@/features/agencies/queries";
import { OrderFilters } from "@/features/orders/components/order-filters";
import { OrderReportTable } from "@/features/orders/components/order-report-table";
import { coveredIn, getCoveredDays, getOrderFilterOptions, listOrders } from "@/features/orders/queries";
import { rowsFromOrders } from "@/features/orders/report-rows";
import { formatNumber } from "@/lib/format";
import { intParam, param, resolveRange, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Commandes" };

const LIMIT = 5000;

export default function OrdersPage({ searchParams }: PageProps<"/commandes">) {
  return (
    <>
      <PageHeader title="Commandes" description="Les commandes importées, présentées comme le rapport Salesforce « Commandes Distributeur »." />
      <Suspense fallback={<TableSkeleton tiles={0} />}>
        <Orders searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Orders({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = await getRequestDb();
  const covered = await getCoveredDays(db);
  if (covered.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Aucune commande pour l'instant"
        action={{ label: "Importer un fichier", href: "/imports" }}
      />
    );
  }

  const { range, preset } = resolveRange(params, covered[covered.length - 1], "day");
  const sellerId = intParam(params, "seller");
  const [seller] = sellerId ? await db.select({ name: sellers.name }).from(sellers).where(eq(sellers.id, sellerId)) : [];
  const { rows, truncated } = await listOrders(db, {
    range,
    agencyId: intParam(params, "agency"),
    sellerId,
    orderType: param(params, "type"),
    status: param(params, "status"),
    offerFamily: param(params, "family"),
    includeRemoved: param(params, "removed") === "1",
    limit: LIMIT,
  });
  const [options, agencies] = [await getOrderFilterOptions(db), await getAgencyOptions(db)];

  return (
    <PendingNavigationProvider>
      <RangeFilter params={params} range={range} preset={preset} coveredDays={coveredIn(covered, range).length} />
      <OrderFilters params={params} options={options} agencies={agencies} sellerName={seller?.name ?? null} />
      <PendingFrame>
        {truncated && (
          <Alert>
            <Info />
            <AlertDescription>
              Affichage limité aux {formatNumber(LIMIT)} commandes les plus récentes : réduisez la période pour tout voir.
            </AlertDescription>
          </Alert>
        )}
        <OrderReportTable rows={rowsFromOrders(rows)} exportName={`commandes_${range.from}_${range.to}`} />
      </PendingFrame>
    </PendingNavigationProvider>
  );
}
