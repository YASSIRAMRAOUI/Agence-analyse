import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getRequestDb } from "@/db/request";
import { ImportHistoryTable } from "@/features/imports/components/import-history-table";
import { ImportUploader } from "@/features/imports/components/import-uploader";
import { listImports } from "@/features/imports/queries";

export const metadata: Metadata = { title: "Imports" };

export default function ImportsPage() {
  return (
    <>
      <PageHeader
        title="Imports"
        description="Ajoutez l'export du jour et retrouvez l'historique de tous les fichiers importés."
      />
      <ImportUploader />
      <Card>
        <CardHeader>
          <CardTitle>Historique</CardTitle>
          <CardDescription>
            Pour un même jour, l&apos;export le plus récent fait foi. Supprimer un import recalcule les commandes à partir des autres.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
            <ImportHistory />
          </Suspense>
        </CardContent>
      </Card>
    </>
  );
}

async function ImportHistory() {
  const rows = await listImports(await getRequestDb());
  return <ImportHistoryTable rows={rows} />;
}
