import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { BreakdownBars } from "@/components/charts/breakdown-bars";
import { DailyOrdersChart } from "@/components/charts/daily-orders-chart";
import { RangeFilter } from "@/components/filters/range-filter";
import { Delta } from "@/components/kpi/delta";
import { StatTile } from "@/components/kpi/stat-tile";
import { TargetMeter } from "@/components/kpi/target-meter";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { TableSkeleton } from "@/components/table-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getRequestDb } from "@/db/request";
import { AgencyEditDialog } from "@/features/agencies/components/agency-edit-dialog";
import { getAgency, getAgencySellers } from "@/features/agencies/queries";
import { OrderReportTable } from "@/features/orders/components/order-report-table";
import { rowsFromOrders } from "@/features/orders/report-rows";
import { coveredIn, getBreakdown, getCoveredDays, getDailySeries, getMetrics, listOrders } from "@/features/orders/queries";
import { daysBetween, localIsoDate, previousPeriod, startOfMonth } from "@/lib/dates";
import { formatDate, formatDayCount, formatMoney, formatNumber, formatRange, relativeChange } from "@/lib/format";
import { resolveRange, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Agence" };

export default function AgencyPage({ params, searchParams }: PageProps<"/agences/[id]">) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <AgencyDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function AgencyDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const agencyId = Number(id);
  if (!Number.isInteger(agencyId) || agencyId <= 0) notFound();
  const db = await getRequestDb();
  const agency = await getAgency(db, agencyId);
  if (!agency) notFound();

  const covered = await getCoveredDays(db);
  const anchor = covered.at(-1) ?? agency.lastOrderDate ?? localIsoDate(new Date());
  const { range, preset } = resolveRange(query, anchor, "month");
  const previous = previousPeriod(range);
  const scope = { agencyId };
  const metrics = await getMetrics(db, range, scope);
  const previousMetrics = await getMetrics(db, previous, scope);
  const daily = await getDailySeries(db, range, scope);
  const offers = await getBreakdown(db, "subscription_offer", range, scope);
  const sellers = await getAgencySellers(db, agencyId, range);
  const { rows: orders } = await listOrders(db, { range, agencyId, includeRemoved: true });
  const monthMetrics = agency.monthlyTarget ? await getMetrics(db, { from: startOfMonth(range.to), to: range.to }, scope) : null;

  const coveredDays = coveredIn(covered, range).length;
  const previousCovered = coveredIn(covered, previous).length > 0;
  const reference = `vs ${formatRange(previous.from, previous.to)}`;
  const delta = (current: number, before: number) =>
    previousCovered ? <Delta change={relativeChange(current, before)} reference={reference} /> : undefined;
  const salesforceUrl = agency.sfId && agency.sampleOrderUrl ? agency.sampleOrderUrl.replace(/[^/]+$/, agency.sfId) : null;
  const idleDays = agency.lastOrderDate ? daysBetween(agency.lastOrderDate, anchor) : null;

  return (
    <PendingNavigationProvider>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {agency.name}
            {agency.code && <Badge variant="secondary">{agency.code}</Badge>}
            {!agency.isActive && <Badge variant="outline">Non suivie</Badge>}
          </span>
        }
        description={[agency.zone, agency.city, agency.manager && `Responsable : ${agency.manager}`].filter(Boolean).join(" · ") || agency.label}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/agences">
                <ArrowLeft data-icon="inline-start" /> Agences
              </Link>
            </Button>
            {salesforceUrl && (
              <Button asChild size="sm" variant="outline">
                <a href={salesforceUrl} target="_blank" rel="noreferrer">
                  <ExternalLink data-icon="inline-start" /> Salesforce
                </a>
              </Button>
            )}
            <AgencyEditDialog
              agency={{
                id: agency.id,
                name: agency.name,
                label: agency.label,
                zone: agency.zone,
                city: agency.city,
                manager: agency.manager,
                phone: agency.phone,
                monthlyTarget: agency.monthlyTarget,
                notes: agency.notes,
                isActive: agency.isActive,
              }}
            />
          </>
        }
      />
      <RangeFilter params={query} range={range} preset={preset} coveredDays={coveredDays} />
      <PendingFrame>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            hero
            label="Commandes"
            value={formatNumber(metrics.orders)}
            hint={`${formatNumber(metrics.acquisitions)} acquisitions · ${formatNumber(metrics.migrations)} migrations`}
            deltas={delta(metrics.orders, previousMetrics.orders)}
          />
          <StatTile
            label="Montant"
            value={formatMoney(metrics.amountCents, { compact: true })}
            deltas={delta(metrics.amountCents, previousMetrics.amountCents)}
          />
          <StatTile
            label="Jours avec commandes"
            value={
              <>
                {formatNumber(daily.filter((d) => d.orders > 0).length)}
                <span className="text-base font-normal text-muted-foreground"> / {formatNumber(coveredDays)}</span>
              </>
            }
            hint={`${formatNumber(metrics.sellers)} vendeur${metrics.sellers > 1 ? "s" : ""} actif${metrics.sellers > 1 ? "s" : ""}`}
          />
          {agency.monthlyTarget && monthMetrics ? (
            <StatTile
              label="Objectif du mois"
              value={`${Math.round((monthMetrics.orders / agency.monthlyTarget) * 100)} %`}
              hint={<TargetMeter value={monthMetrics.orders} target={agency.monthlyTarget} />}
            />
          ) : (
            <StatTile
              label="Dernière commande"
              value={agency.lastOrderDate ? formatDate(agency.lastOrderDate) : "—"}
              hint={idleDays == null ? undefined : idleDays === 0 ? "le dernier jour avec données" : `il y a ${formatDayCount(idleDays)}`}
            />
          )}
        </section>

        <DailyOrdersChart data={daily} title="Commandes par jour" description={formatRange(range.from, range.to)} />

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Fiche</CardTitle>
              <CardDescription>Informations fixes, modifiables</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <InfoRow label="Code">{agency.code}</InfoRow>
                <InfoRow label="Libellé Salesforce">{agency.label}</InfoRow>
                <InfoRow label="Zone">{agency.zone}</InfoRow>
                <InfoRow label="Ville">{agency.city}</InfoRow>
                <InfoRow label="Responsable">{agency.manager}</InfoRow>
                <InfoRow label="Téléphone">{agency.phone}</InfoRow>
                <InfoRow label="Objectif mensuel">{agency.monthlyTarget ? `${formatNumber(agency.monthlyTarget)} commandes` : null}</InfoRow>
                <InfoRow label="Première commande">{agency.firstOrderDate ? formatDate(agency.firstOrderDate) : null}</InfoRow>
                <InfoRow label="Total historique">{`${formatNumber(agency.totalOrders)} commandes`}</InfoRow>
              </dl>
              {agency.notes && <p className="mt-4 rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-line">{agency.notes}</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Offres</CardTitle>
              <CardDescription>Commandes par offre souscrite sur la période</CardDescription>
            </CardHeader>
            <CardContent>
              <BreakdownBars items={offers} empty="Aucune commande sur la période." />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Vendeurs</CardTitle>
              <CardDescription>Commandes créées pour cette agence sur la période</CardDescription>
            </CardHeader>
            <CardContent>
              {sellers.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Aucune commande sur la période.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vendeur</TableHead>
                      <TableHead className="text-right">Commandes</TableHead>
                      <TableHead className="text-right">Montant</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sellers.map((s) => (
                      <TableRow key={s.sellerId}>
                        <TableCell>
                          <span className="block font-medium">{s.name}</span>
                          <span className="text-xs text-muted-foreground">dernière le {formatDate(s.lastOrderDate)}</span>
                        </TableCell>
                        <TableCell className="text-right tabular">{formatNumber(s.orders)}</TableCell>
                        <TableCell className="text-right tabular">{formatMoney(s.amountCents, { round: true })}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Commandes</CardTitle>
            <CardDescription>{formatRange(range.from, range.to)} · les commandes retirées apparaissent grisées</CardDescription>
          </CardHeader>
          <CardContent>
            <OrderReportTable
              rows={rowsFromOrders(orders)}
              exportName={`commandes_${agency.code ?? agency.id}_${range.from}_${range.to}`}
              hiddenColumns={["agency"]}
              pageSize={50}
            />
          </CardContent>
        </Card>
      </PendingFrame>
    </PendingNavigationProvider>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children || <span className="text-muted-foreground">—</span>}</dd>
    </>
  );
}
