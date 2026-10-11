import type { Metadata } from "next";
import { Package } from "lucide-react";
import { cache, Suspense } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { getRequestDb } from "@/db/request";
import { AddForfaitButton } from "@/features/forfaits/components/forfait-dialog";
import { ForfaitsTable } from "@/features/forfaits/components/forfaits-table";
import { offerChoices } from "@/features/forfaits/components/offer-choices";
import { UnknownOffers } from "@/features/forfaits/components/unknown-offers";
import { listForfaits, listUnknownOffers } from "@/features/forfaits/service";

export const metadata: Metadata = { title: "Forfaits" };

/** Read once per request: the header's form suggests from the list the table shows. */
const loadForfaits = cache(async () => listForfaits(await getRequestDb()));

export default function ForfaitsPage() {
  return (
    <>
      <PageHeader
        title="Forfaits"
        description="Les offres vendues, telles que le rapport quotidien les nomme."
        actions={
          <Suspense fallback={<AddForfaitButton />}>
            <AddForfait />
          </Suspense>
        }
      />
      <Suspense fallback={<TableSkeleton tiles={0} />}>
        <Forfaits />
      </Suspense>
    </>
  );
}

async function AddForfait() {
  return <AddForfaitButton offers={offerChoices(await loadForfaits())} />;
}

async function Forfaits() {
  const [rows, unknown] = await Promise.all([loadForfaits(), getRequestDb().then(listUnknownOffers)]);
  const offers = offerChoices(rows);
  return (
    <>
      <UnknownOffers offers={unknown} choices={offers} />
      {rows.length === 0 ? (
        <EmptyState icon={Package} title="Aucun forfait" description="Ajoutez les offres vendues pour que leurs commandes soient comptées." />
      ) : (
        <ForfaitsTable rows={rows} offers={offers} />
      )}
    </>
  );
}
