import type { Metadata } from "next";
import { Suspense } from "react";
import { MonthNav } from "@/components/filters/month-nav";
import { LocalDateTime } from "@/components/local-date-time";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getRequestDb } from "@/db/request";
import { ObjectivesGrid } from "@/features/objectives/components/objectives-grid";
import { ObjectivesHistoryTable } from "@/features/objectives/components/objectives-history-table";
import { ObjectivesUploader } from "@/features/objectives/components/objectives-uploader";
import { getObjectiveMonths, getObjectivesTable, listObjectivesUploads } from "@/features/objectives/service";
import { monthParam } from "@/lib/search-params";

export const metadata: Metadata = { title: "Objectifs" };

export default function ObjectivesPage({ searchParams }: PageProps<"/objectifs">) {
  return (
    <>
      <PageHeader title="Objectifs" description="Les objectifs mensuels de mes utilisateurs." />
      <ObjectivesUploader />
      <PendingNavigationProvider>
        <Suspense fallback={<ObjectivesSkeleton />}>
          <Objectives searchParams={searchParams} />
        </Suspense>
      </PendingNavigationProvider>
    </>
  );
}

async function Objectives({ searchParams }: Pick<PageProps<"/objectifs">, "searchParams">) {
  const params = await searchParams;
  const db = await getRequestDb();
  const months = await getObjectiveMonths(db);
  const uploads = await listObjectivesUploads(db);
  // A month without objectives (never uploaded, or its uploads deleted since) falls back to the most recent one.
  const requested = monthParam(params);
  const month = requested && months.includes(requested) ? requested : months.at(0);
  const table = month ? await getObjectivesTable(db, month) : null;

  return (
    <PendingFrame>
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Objectifs en vigueur</CardTitle>
          {table && <MonthNav month={table.month} months={months} params={params} />}
        </CardHeader>
        <CardContent className="grid gap-3">
          {table ? (
            <>
              <ObjectivesGrid
                columns={table.columns.map((column) => column.name)}
                rows={table.rows.map((row) => ({ key: row.sellerId, agency: row.agency, seller: row.seller, values: row.values }))}
                totals={table.totals}
              />
              {table.upload && (
                <p className="min-w-0 text-xs wrap-anywhere text-muted-foreground">
                  Fichier : {table.upload.fileName ?? "sans nom"} · importé le <LocalDateTime value={table.upload.importedAt} />
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Aucun objectif importé.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Historique</CardTitle>
        </CardHeader>
        <CardContent>
          {uploads.length > 0 ? (
            <ObjectivesHistoryTable uploads={uploads} />
          ) : (
            <p className="text-sm text-muted-foreground">Aucun import pour l&apos;instant.</p>
          )}
        </CardContent>
      </Card>
    </PendingFrame>
  );
}

function ObjectivesSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <Skeleton className="h-72 rounded-xl" />
      <Skeleton className="h-56 rounded-xl" />
    </div>
  );
}
