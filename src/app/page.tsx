import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleAlert, CircleSlash, Clock3, ExternalLink, Sparkles, Upload } from "lucide-react";
import { BreakdownBars } from "@/components/charts/breakdown-bars";
import { DailyOrdersChart } from "@/components/charts/daily-orders-chart";
import { EmptyState } from "@/components/empty-state";
import { DayNavigator } from "@/components/filters/day-navigator";
import { Delta } from "@/components/kpi/delta";
import { Sparkline } from "@/components/kpi/sparkline";
import { StatTile } from "@/components/kpi/stat-tile";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getRequestDb } from "@/db/request";
import { coveredIn, getCoveredDays, getDashboard, type DashboardData, type Metrics } from "@/features/orders/queries";
import { daysBetween, isIsoDate } from "@/lib/dates";
import {
  formatDate,
  formatDateLong,
  formatDayCount,
  formatDayShort,
  formatDecimal,
  formatMoney,
  formatMonth,
  formatNumber,
  relativeChange,
} from "@/lib/format";
import { param, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Tableau de bord" };

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const db = await getRequestDb();
  const covered = await getCoveredDays(db);

  if (covered.length === 0) {
    return (
      <>
        <PageHeader title="Tableau de bord" description="Activité quotidienne des agences." />
        <EmptyState
          icon={Upload}
          title="Aucune donnée pour l'instant"
          description="Importez un export « Commandes Distributeur » (fichier .txt) pour voir l'activité des agences."
          action={{ label: "Importer un fichier", href: "/imports" }}
        />
      </>
    );
  }

  const latestDay = covered[covered.length - 1];
  const requested = param(params, "day");
  const day = isIsoDate(requested) ? requested : latestDay;
  const data = await getDashboard(db, day, covered);
  const previousMonthCovered = coveredIn(covered, data.monthToDate.previousRange).length > 0;

  return (
    <PendingNavigationProvider>
      <PageHeader
        title="Tableau de bord"
        description={<span className="first-letter:uppercase">{formatDateLong(day)}</span>}
        actions={
          <DayNavigator
            day={day}
            previousDay={covered.filter((d) => d < day).at(-1) ?? null}
            nextDay={covered.find((d) => d > day) ?? null}
            latestDay={latestDay}
          />
        }
      />
      <PendingFrame>
        {!data.covered && (
          <Alert>
            <CircleAlert />
            <AlertTitle>Aucun export importé pour le {formatDate(day)}</AlertTitle>
            <AlertDescription>Les chiffres de ce jour sont inconnus, pas nuls. Importez l&apos;export du jour pour les voir.</AlertDescription>
          </Alert>
        )}
        <KpiSection data={data} />
        <DailyOrdersChart
          data={data.daily}
          title="Commandes par jour"
          description={`30 derniers jours, par type de commande · total du ${formatDayShort(day)} indiqué au-dessus de sa colonne`}
          highlightDay={day}
        />
        <section className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <AgencyRanking data={data} />
          <Attention data={data} />
        </section>
        <section className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Offres du jour</CardTitle>
              <CardDescription>Commandes par offre souscrite, le {formatDate(day)}</CardDescription>
            </CardHeader>
            <CardContent>
              <BreakdownBars items={data.offers} empty="Aucune commande ce jour." />
            </CardContent>
          </Card>
          <MonthToDate data={data} previousCovered={previousMonthCovered} />
        </section>
      </PendingFrame>
    </PendingNavigationProvider>
  );
}

function KpiSection({ data }: { data: DashboardData }) {
  const { current, previous, referenceAverage: avg, previousDay, referenceDays } = data;
  const vsPrevious = previousDay ? `vs ${formatDayShort(previousDay)}` : "vs veille";
  const vsAverage = `vs moyenne ${referenceDays.length} j`;
  const trend = data.daily.filter((p) => p.covered).slice(-14);
  const deltas = (pick: (m: Metrics) => number, upIsGood = true) => (
    <>
      <Delta change={previous ? relativeChange(pick(current), pick(previous)) : null} reference={vsPrevious} upIsGood={upIsGood} />
      <Delta change={avg ? relativeChange(pick(current), pick(avg)) : null} reference={vsAverage} upIsGood={upIsGood} />
    </>
  );
  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,2fr)]">
      <StatTile
        hero
        label="Commandes du jour"
        value={formatNumber(current.orders)}
        hint={`${formatNumber(current.acquisitions)} acquisitions · ${formatNumber(current.migrations)} migrations`}
        trend={<Sparkline values={trend.map((p) => p.orders)} width={120} height={44} />}
        deltas={deltas((m) => m.orders)}
      />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
        <StatTile label="Montant total" value={formatMoney(current.amountCents, { compact: true })} deltas={deltas((m) => m.amountCents)} />
        <StatTile
          label="Agences actives"
          value={formatNumber(current.agencies)}
          hint={`sur ${formatNumber(data.knownAgencies)} agences suivies`}
          deltas={<Delta change={avg ? relativeChange(current.agencies, avg.agencies) : null} reference={vsAverage} />}
        />
        <StatTile
          label="Vendeurs actifs"
          value={formatNumber(current.sellers)}
          deltas={<Delta change={avg ? relativeChange(current.sellers, avg.sellers) : null} reference={vsAverage} />}
        />
        <StatTile
          label="En cours d'activation"
          value={formatNumber(current.pending)}
          icon={<Clock3 className="size-4 text-status-warning" aria-hidden />}
          hint={`${formatNumber(current.activated)} commandes activées`}
          deltas={<Delta change={avg ? relativeChange(current.pending, avg.pending) : null} reference={vsAverage} upIsGood={false} />}
        />
        <StatTile
          label="Avec portabilité"
          value={formatNumber(current.portability)}
          hint={current.orders ? `${Math.round((current.portability / current.orders) * 100)} % des commandes` : undefined}
        />
        <StatTile
          label="Mois en cours"
          value={formatNumber(data.monthToDate.metrics.orders)}
          hint={`commandes du 1er au ${formatDayShort(data.day)}`}
          deltas={
            <Delta
              change={relativeChange(data.monthToDate.metrics.orders, data.monthToDate.previous.orders)}
              reference={`vs ${formatMonth(data.monthToDate.previousRange.from)} à date`}
            />
          }
        />
      </div>
    </section>
  );
}

function AgencyRanking({ data }: { data: DashboardData }) {
  const rows = data.agencies.slice(0, 12);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Agences du jour</CardTitle>
        <CardDescription>
          {data.agencies.length} agence{data.agencies.length > 1 ? "s" : ""} avec au moins une commande · comparé à leur moyenne sur{" "}
          {data.referenceDays.length} jour{data.referenceDays.length > 1 ? "s" : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Aucune commande ce jour.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">#</TableHead>
                <TableHead>Agence</TableHead>
                <TableHead className="text-right">Commandes</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Montant</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Moy. habituelle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((a, i) => (
                <TableRow key={a.agencyId}>
                  <TableCell className="text-muted-foreground tabular">{i + 1}</TableCell>
                  <TableCell className="max-w-[16rem]">
                    <Link href={`/agences/${a.agencyId}`} className="block truncate font-medium hover:underline">
                      {a.name}
                    </Link>
                    <span className="text-xs text-muted-foreground">{a.code}</span>
                  </TableCell>
                  <TableCell className="text-right font-medium tabular">{formatNumber(a.orders)}</TableCell>
                  <TableCell className="hidden text-right tabular sm:table-cell">{formatMoney(a.amountCents, { round: true })}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    {a.referenceAverage == null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className="inline-flex flex-col items-end">
                        <span className="tabular">{formatDecimal(a.referenceAverage)} / j</span>
                        {a.referenceAverage === 0 ? (
                          <span className="text-xs text-muted-foreground">pas de commande récente</span>
                        ) : (
                          <Delta change={relativeChange(a.orders, a.referenceAverage)} reference="" />
                        )}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {data.agencies.length > rows.length && (
          <Link href={`/agences?from=${data.day}&to=${data.day}`} className="mt-3 inline-block text-sm text-muted-foreground hover:underline">
            Voir les {data.agencies.length} agences du jour →
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

function Attention({ data }: { data: DashboardData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Points d&apos;attention</CardTitle>
        <CardDescription>Ce qui mérite un suivi pour le {formatDate(data.day)}</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-5">
        <AttentionGroup
          icon={<CircleAlert className="size-4 text-status-serious" aria-hidden />}
          title="Agences actives récemment, sans commande ce jour"
          count={data.inactive.length}
          empty="Toutes les agences actives ces derniers jours ont commandé."
        >
          {data.inactive.slice(0, 6).map((a) => (
            <AttentionItem key={a.agencyId} href={`/agences/${a.agencyId}`} title={a.name}>
              {formatNumber(a.recentOrders)} cmd sur {data.referenceDays.length} j
              {a.lastOrderDate && ` · dernière le ${formatDayShort(a.lastOrderDate)}`}
            </AttentionItem>
          ))}
        </AttentionGroup>
        <AttentionGroup
          icon={<Clock3 className="size-4 text-status-warning" aria-hidden />}
          title="Commandes en cours d'activation"
          count={data.pending.length}
          empty="Aucune commande en attente d'activation."
        >
          {data.pending.slice(0, 6).map((o) => (
            <li key={o.orderNumber} className="grid min-w-0 text-sm">
              <span className="truncate">
                {o.url ? (
                  <a href={o.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {o.orderNumber} <ExternalLink className="inline size-3" aria-label="Ouvrir dans Salesforce" />
                  </a>
                ) : (
                  <span className="font-medium">{o.orderNumber}</span>
                )}{" "}
                <span className="text-muted-foreground">· {o.agencyName ?? "Agence inconnue"}</span>
              </span>
              <span className="truncate text-xs text-muted-foreground">{o.offer}</span>
            </li>
          ))}
        </AttentionGroup>
        <AttentionGroup
          icon={<Sparkles className="size-4 text-status-good" aria-hidden />}
          title="Premières commandes"
          count={data.newAgencies.length}
          empty="Aucune nouvelle agence ce jour."
        >
          {data.newAgencies.slice(0, 6).map((a) => (
            <AttentionItem key={a.agencyId} href={`/agences/${a.agencyId}`} title={a.name}>
              {a.code}
            </AttentionItem>
          ))}
        </AttentionGroup>
        <AttentionGroup
          icon={<CircleSlash className="size-4 text-status-critical" aria-hidden />}
          title="Agences sans commande depuis plus de 7 jours"
          count={data.dormant.length}
          empty="Aucune agence en sommeil."
        >
          {data.dormant.slice(0, 6).map((a) => (
            <AttentionItem key={a.agencyId} href={`/agences/${a.agencyId}`} title={a.name}>
              {a.lastOrderDate
                ? `dernière commande il y a ${formatDayCount(daysBetween(a.lastOrderDate, data.day))}`
                : "aucune commande"}
            </AttentionItem>
          ))}
        </AttentionGroup>
      </CardContent>
    </Card>
  );
}

function AttentionGroup({
  icon,
  title,
  count,
  empty,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  count: number;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 items-start gap-2 text-sm font-medium">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <span className="min-w-0 flex-1">{title}</span>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs tabular">{count}</span>
      </div>
      {count === 0 ? (
        <p className="text-xs text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid min-w-0 gap-2 border-l pl-3">
          {children}
          {count > 6 && <li className="text-xs text-muted-foreground">+ {count - 6} autre{count - 6 > 1 ? "s" : ""}</li>}
        </ul>
      )}
    </div>
  );
}

function AttentionItem({ href, title, children }: { href: string; title: string; children: React.ReactNode }) {
  return (
    <li className="grid min-w-0 text-sm">
      <Link href={href} className="truncate font-medium hover:underline">
        {title}
      </Link>
      <span className="truncate text-xs text-muted-foreground">{children}</span>
    </li>
  );
}

function MonthToDate({ data, previousCovered }: { data: DashboardData; previousCovered: boolean }) {
  const { metrics, previous, range, previousRange } = data.monthToDate;
  const rows: { label: string; current: number; previous: number; format: (n: number) => string }[] = [
    { label: "Commandes", current: metrics.orders, previous: previous.orders, format: formatNumber },
    { label: "Acquisitions", current: metrics.acquisitions, previous: previous.acquisitions, format: formatNumber },
    { label: "Migrations", current: metrics.migrations, previous: previous.migrations, format: formatNumber },
    { label: "Montant", current: metrics.amountCents, previous: previous.amountCents, format: (n) => formatMoney(n, { round: true }) },
    { label: "Agences actives", current: metrics.agencies, previous: previous.agencies, format: formatNumber },
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Mois en cours</CardTitle>
        <CardDescription>
          Du {formatDayShort(range.from)} au {formatDayShort(range.to)}, comparé à la même période de {formatMonth(previousRange.from)}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Indicateur</TableHead>
              <TableHead className="text-right first-letter:uppercase">{formatMonth(range.from)}</TableHead>
              <TableHead className="text-right first-letter:uppercase">{formatMonth(previousRange.from)}</TableHead>
              <TableHead className="text-right">Évolution</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell>{r.label}</TableCell>
                <TableCell className="text-right font-medium tabular">{r.format(r.current)}</TableCell>
                <TableCell className="text-right tabular text-muted-foreground">
                  {previousCovered ? r.format(r.previous) : "pas de données"}
                </TableCell>
                <TableCell className="text-right">
                  {previousCovered ? <Delta change={relativeChange(r.current, r.previous)} reference="" /> : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <>
      <PageHeader title="Tableau de bord" description="Chargement…" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,2fr)]">
        <Skeleton className="h-44 rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </>
  );
}
