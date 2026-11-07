import type { Metadata } from "next";
import { Store } from "lucide-react";
import { Suspense } from "react";
import { EmptyState } from "@/components/empty-state";
import { RangeFilter } from "@/components/filters/range-filter";
import { OptionFilter } from "@/components/filters/option-filter";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { getRequestDb } from "@/db/request";
import { AgenciesTable } from "@/features/agencies/components/agencies-table";
import { AddAgencyButton } from "@/features/agencies/components/agency-dialog";
import { getCoveredDays } from "@/features/orders/queries";
import { summarize } from "@/features/sales/pivot";
import { getSales } from "@/features/sales/queries";
import { listUsers } from "@/features/sellers/service";
import { localIsoDate } from "@/lib/dates";
import { intParam, resolveRange, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Agences" };

export default function AgenciesPage({ searchParams }: PageProps<"/agences">) {
  return (
    <>
      <PageHeader title="Agences" description="Mes agences et leurs utilisateurs." actions={<AddAgencyButton />} />
      <Suspense fallback={<TableSkeleton tiles={0} />}>
        <Agencies searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Agencies({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = await getRequestDb();
  // Presets end on the last day a report covers; today while there is none.
  const anchor = (await getCoveredDays(db)).at(-1) ?? localIsoDate(new Date());
  const { range, preset } = resolveRange(params, anchor, "month");
  const data = await getSales(db, range);
  if (data.agencies.length === 0) {
    return <EmptyState icon={Store} title="Aucune agence" description="Ajoutez vos agences pour commencer." />;
  }

  const requested = intParam(params, "forfait");
  const typeId = data.types.find((t) => t.id === requested)?.id ?? null;
  const summary = summarize(data, typeId);
  // The selected offer, or the offers sold in the period: the others would be columns of zeros.
  const types = data.types.filter((t) => (typeId == null ? (summary.byType[t.id] ?? 0) > 0 : t.id === typeId));
  const users = (await listUsers(db)).map((u) => ({ id: u.id, name: u.name, agencyId: u.agencyId, agencyName: u.agencyName }));

  return (
    <PendingNavigationProvider>
      <RangeFilter params={params} range={range} preset={preset} coveredDays={data.coveredDays.length}>
        <OptionFilter param="forfait" label="Forfait" allLabel="Tous les forfaits" options={data.types} value={typeId} params={params} />
      </RangeFilter>
      <PendingFrame>
        <AgenciesTable summary={summary} types={types} users={users} />
      </PendingFrame>
    </PendingNavigationProvider>
  );
}
