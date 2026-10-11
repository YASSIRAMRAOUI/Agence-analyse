import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getRequestDb } from "@/db/request";
import { ImportHistoryTable } from "@/features/imports/components/import-history-table";
import { ImportUploader } from "@/features/imports/components/import-uploader";
import { listImports } from "@/features/imports/queries";

export const metadata: Metadata = { title: "Rapport quotidien" };

export default function ImportsPage() {
  return (
    <>
      <PageHeader title="Rapport quotidien" description="Importez le rapport du jour ; l'historique garde tous les fichiers." />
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
