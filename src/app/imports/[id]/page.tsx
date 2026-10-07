import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, CircleCheck, Download, TriangleAlert } from "lucide-react";
import { LocalDateTime } from "@/components/local-date-time";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getRequestDb } from "@/db/request";
import { DeleteImportButton } from "@/features/imports/components/delete-import-button";
import { ImportEffect } from "@/features/imports/components/import-effect";
import { getAgencyResolver } from "@/features/agencies/queries";
import { OrderReportTable } from "@/features/orders/components/order-report-table";
import { rowsFromRecords } from "@/features/orders/report-rows";
import { getImportDetail } from "@/features/imports/queries";
import { DATASET_LABELS } from "@/features/imports/service";
import { formatMoney, formatNumber, formatRange } from "@/lib/format";

export const metadata: Metadata = { title: "Import" };

export default function ImportPage({ params }: PageProps<"/imports/[id]">) {
  return (
    <Suspense fallback={<TableSkeleton tiles={3} />}>
      <ImportDetail params={params} />
    </Suspense>
  );
}

async function ImportDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const importId = Number(id);
  if (!Number.isInteger(importId) || importId <= 0) notFound();
  const db = await getRequestDb();
  const detail = await getImportDetail(db, importId);
  if (!detail) notFound();
  const agencyIdOf = await getAgencyResolver(db);

  const label = detail.fileName ?? "Texte collé";
  const failed = detail.checks.filter((c) => !c.ok);
  return (
    <>
      <PageHeader
        title={label}
        description={
          <>
            {DATASET_LABELS[detail.dataset] ?? detail.dataset} · importé le <LocalDateTime value={detail.importedAt} />
          </>
        }
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/imports">
                <ArrowLeft data-icon="inline-start" /> Imports
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={`/api/imports/${detail.id}/raw`}>
                <Download data-icon="inline-start" /> Fichier d&apos;origine
              </a>
            </Button>
            <DeleteImportButton importId={detail.id} label={label} redirectTo="/imports" />
          </>
        }
      />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Fact label="Jour(s) couvert(s)">
          {formatRange(detail.periodStart, detail.periodEnd)}
          {detail.meta?.periodLabel && <span className="text-sm text-muted-foreground"> · {detail.meta.periodLabel}</span>}
        </Fact>
        <Fact label="Commandes">{formatNumber(detail.rowCount)}</Fact>
        <Fact label="Montant total">{formatMoney(detail.totalAmountCents)}</Fact>
        <Fact label="Effet lors de l'import">
          <span className="text-base font-normal">
            <ImportEffect stats={detail.stats} />
          </span>
        </Fact>
      </section>

      {(failed.length > 0 || detail.warnings.length > 0) && (
        <Alert>
          <TriangleAlert />
          <AlertTitle>Points à vérifier</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {failed.map((c) => (
                <li key={c.label}>
                  {c.label} : {c.actual} lu(s), {c.expected} attendu(s) d&apos;après le rapport
                </li>
              ))}
              {detail.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Contrôles</CardTitle>
            <CardDescription>Lignes lues comparées aux totaux affichés dans le rapport</CardDescription>
          </CardHeader>
          <CardContent>
            {detail.checks.length === 0 ? (
              <p className="text-sm text-muted-foreground">Le fichier ne contenait pas de totaux à comparer.</p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {detail.checks.map((c) => (
                  <li key={c.label} className="flex items-center gap-2">
                    {c.ok ? (
                      <CircleCheck className="size-4 text-status-good" aria-label="Réussi" />
                    ) : (
                      <TriangleAlert className="size-4 text-status-serious" aria-label="En échec" />
                    )}
                    <span>{c.label}</span>
                    <span className="ml-auto text-muted-foreground tabular">
                      {c.actual} {c.ok ? "" : `≠ ${c.expected}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Rapport Salesforce</CardTitle>
            <CardDescription>
              {detail.meta?.reportTitle ?? "Titre inconnu"}
              {detail.meta?.reportId && ` · ${detail.meta.reportId}`} · enregistré le <LocalDateTime value={detail.capturedAt} />
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {detail.meta?.filters.length ? (
              <FilterList title="Filtres" items={detail.meta.filters} />
            ) : null}
            {detail.meta?.lockedFilters.length ? (
              <FilterList title="Filtres verrouillés" items={detail.meta.lockedFilters} />
            ) : null}
            {!detail.meta?.filters.length && !detail.meta?.lockedFilters.length && (
              <p className="text-muted-foreground">Aucun filtre trouvé dans le fichier.</p>
            )}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Lignes du fichier</CardTitle>
          <CardDescription>Telles qu&apos;elles ont été lues dans ce fichier (historique, indépendamment des imports suivants)</CardDescription>
        </CardHeader>
        <CardContent>
          <OrderReportTable
            rows={rowsFromRecords(detail.records, agencyIdOf)}
            exportName={`import_${detail.id}_${detail.periodStart}`}
            emptyMessage="Ce fichier ne contenait aucune commande."
          />
        </CardContent>
      </Card>
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Card size="sm" className="gap-1 px-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold">{children}</span>
    </Card>
  );
}

function FilterList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs font-medium text-muted-foreground uppercase">{title}</span>
      <ul className="grid gap-0.5">
        {items.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </div>
  );
}
