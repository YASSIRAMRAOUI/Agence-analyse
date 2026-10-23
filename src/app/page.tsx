import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarX, Info, Store, Upload } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MonthNav } from "@/components/filters/month-nav";
import { TypeFilter } from "@/components/filters/type-filter";
import { StatTile } from "@/components/kpi/stat-tile";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { getRequestDb } from "@/db/request";
import { AgencyBarsCard } from "@/features/dashboard/components/agency-bars";
import { DetailTable } from "@/features/dashboard/components/detail-table";
import { EvolutionChart } from "@/features/dashboard/components/evolution-chart";
import { ObjectivesCard } from "@/features/dashboard/components/objectives-card";
import { ShareDonut } from "@/features/dashboard/components/share-donut";
import {
  agencyBars,
  daysWithoutReport,
  designationRows,
  evolution,
  forfaitView,
  formatSpan,
  missingDaysLabel,
  monthFigures,
  objectivesView,
  detailData,
  periodViews,
  shares,
  sideOfferIds,
  type MonthFigures,
  type ObjectivesView,
} from "@/features/dashboard/view";
import { getLastImport } from "@/features/imports/queries";
import { breakdown, designationCounts, overTime, summarize, withoutTypes } from "@/features/sales/pivot";
import { getCoveredDays } from "@/features/orders/queries";
import { getFollowedAgencies, getSales } from "@/features/sales/queries";
import { WORKING_CALENDAR } from "@/features/tracking/calendar";
import { DASH } from "@/features/tracking/display";
import { getTrackingMonths, getTrackingReport } from "@/features/tracking/queries";
import { localIsoDate, startOfMonth } from "@/lib/dates";
import { formatDecimal, formatMonth, formatNumber, formatWeekdayLong } from "@/lib/format";
import { intParam, monthParam } from "@/lib/search-params";

const TITLE = "Tableau de bord";
const INLINE_LINK = "underline underline-offset-4 hover:text-foreground";

export const metadata: Metadata = { title: { absolute: `${TITLE} · Agence Analyse` } };

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const params = await searchParams;
  const db = await getRequestDb();

  if ((await getFollowedAgencies(db)).length === 0) {
    return (
      <>
        <PageHeader title={TITLE} />
        <EmptyState
          icon={Store}
          title="Aucune agence suivie"
          description="Choisissez les agences à suivre pour voir leurs ventes."
          action={{ label: "Choisir mes agences", href: "/agences" }}
        />
      </>
    );
  }
  if (!(await getLastImport(db))) {
    return (
      <>
        <PageHeader title={TITLE} />
        <EmptyState
          icon={Upload}
          title="Aucun rapport importé"
          description="Importez le rapport quotidien pour voir les ventes de vos agences."
          action={{ label: "Importer un rapport", href: "/imports" }}
        />
      </>
    );
  }

  const months = await getTrackingMonths(db);
  // Opens on the latest month with a report: objectives uploaded in advance for the next one do not empty the page.
  const lastReportDay = (await getCoveredDays(db)).at(-1);
  // The clock is read here, once the request has started (never while prerendering).
  const month = monthParam(params) ?? startOfMonth(lastReportDay ?? localIsoDate(new Date()));
  const monthName = formatMonth(month);
  const description = `${monthName.replace(/^./, (c) => c.toUpperCase())} · ventes de mes agences`;
  const monthNav = <MonthNav month={month} months={months} params={params} />;

  const { report, lastCoveredDay: lastDay } = await getTrackingReport(db, { month });
  const objectives = objectivesView(report);

  if (!lastDay) {
    return (
      <PendingNavigationProvider>
        <PageHeader title={TITLE} description={description} actions={monthNav} />
        <PendingFrame>
          <EmptyState
            icon={CalendarX}
            title={`Aucun rapport pour ${monthName}`}
            action={{ label: "Importer un rapport", href: "/imports" }}
          />
          <Objectives view={objectives} month={month} />
        </PendingFrame>
      </PendingNavigationProvider>
    );
  }

  // The month up to its last day with a report: later days are not known yet.
  const everything = await getSales(db, { from: month, to: lastDay });
  // Prepaid and services are recognised, not followed here.
  const data = withoutTypes(everything, sideOfferIds(everything.types));
  const requestedType = intParam(params, "forfait");
  const typeId = requestedType != null && data.types.some((t) => t.id === requestedType) ? requestedType : null;

  const summary = summarize(data, typeId);
  // The detail table shows PSP in two columns: PSP49 and PSP 69+.
  const byForfait = detailData(data, typeId);
  const daily = overTime(data, "day", "agency", typeId);
  const weekly = overTime(data, "week", "agency", typeId);

  return (
    <PendingNavigationProvider>
      <PageHeader
        title={TITLE}
        description={description}
        actions={
          <>
            {monthNav}
            <TypeFilter types={data.types} value={typeId} params={params} />
          </>
        }
      />
      <PendingFrame>
        <Notice
          missingDays={daysWithoutReport(data.range, data.coveredDays, WORKING_CALENDAR)}
          unknownOffers={data.unknownOffers.length}
        />
        <Tiles figures={monthFigures(daily, weekly)} />
        <section className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <EvolutionChart data={evolution(daily, weekly)} />
          <AgencyBarsCard data={agencyBars(summary, data.types)} showLegend={typeId == null} />
        </section>
        <section className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <DetailTable
            month={month}
            views={{
              forfait: forfaitView(summarize(byForfait), byForfait.types),
              day: periodViews(byForfait, "day"),
              week: periodViews(byForfait, "week"),
            }}
          />
          {/* Side by side, the detail table sets the height of the row: the donut card fills it and its list scrolls. */}
          <div className="relative xl:min-h-[24rem]">
            <ShareDonut
              className="xl:absolute xl:inset-0"
              month={month}
              shares={shares(breakdown(data, typeId))}
              rows={designationRows(designationCounts(data, typeId))}
            />
          </div>
        </section>
        <Objectives view={objectives} month={month} />
      </PendingFrame>
    </PendingNavigationProvider>
  );
}

/** What makes the figures incomplete, in one line: days without report, offers missing from the forfaits list. */
function Notice({ missingDays, unknownOffers }: { missingDays: string[]; unknownOffers: number }) {
  const missing = missingDaysLabel(missingDays);
  if (!missing && unknownOffers === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <Info className="size-3.5 shrink-0" aria-hidden />
      {missing && (
        <Link href="/imports" className={INLINE_LINK}>
          {missing}
        </Link>
      )}
      {missing && unknownOffers > 0 && <span aria-hidden>·</span>}
      {unknownOffers > 0 && (
        <Link href="/forfaits" className={INLINE_LINK}>
          {unknownOffers > 1 ? `${formatNumber(unknownOffers)} offres non reconnues` : "1 offre non reconnue"}
        </Link>
      )}
    </p>
  );
}

function Tiles({ figures }: { figures: MonthFigures }) {
  const { lastDay, week, dailyAverage, reportDays } = figures;
  return (
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile label="Ventes du mois" value={formatNumber(figures.total)} />
      <StatTile
        label="Dernier jour"
        value={lastDay ? formatNumber(lastDay.sales) : DASH}
        hint={lastDay && formatWeekdayLong(lastDay.day)}
      />
      <StatTile
        label="Dernière semaine"
        value={week ? formatNumber(week.sales) : DASH}
        hint={week && `S${week.week} · ${formatSpan(week.from, week.to)}`}
      />
      <StatTile
        label="Moyenne par jour"
        value={dailyAverage == null ? DASH : formatDecimal(dailyAverage)}
        hint={`${formatNumber(reportDays)} jour${reportDays > 1 ? "s" : ""} avec rapport`}
      />
    </section>
  );
}

/** Sales against the month's objectives; a single line when the month has none. */
function Objectives({ view, month }: { view: ObjectivesView | null; month: string }) {
  if (!view) {
    return (
      <p className="text-sm text-muted-foreground">
        Aucun objectif pour ce mois.{" "}
        <Link href="/objectifs" className={INLINE_LINK}>
          Importer les objectifs
        </Link>
      </p>
    );
  }
  return <ObjectivesCard view={view} month={month} />;
}

function DashboardSkeleton() {
  return (
    <>
      <PageHeader title={TITLE} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </>
  );
}
