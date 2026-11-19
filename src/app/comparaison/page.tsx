import type { Metadata } from "next";
import { Suspense } from "react";
import { Info, Scale } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { MonthNav } from "@/components/filters/month-nav";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { getRequestDb } from "@/db/request";
import { detailData, formatSpan, objectivesView, sideOfferIds } from "@/features/dashboard/view";
import { withoutTypes } from "@/features/sales/pivot";
import { compareTeams, type ComparedTeam } from "@/features/teams/compare";
import { ObjectivesComparison, SalesComparison } from "@/features/teams/components/comparison";
import { getTeamView, listTeams, teamsInForce } from "@/features/teams/service";
import { formatMonth } from "@/lib/format";
import { monthParam } from "@/lib/search-params";

const TITLE = "Comparaison";

export const metadata: Metadata = { title: TITLE };

export default function ComparisonPage({ searchParams }: PageProps<"/comparaison">) {
  return (
    <PendingNavigationProvider>
      <Suspense fallback={<ComparisonSkeleton />}>
        <ComparisonContent searchParams={searchParams} />
      </Suspense>
    </PendingNavigationProvider>
  );
}

async function ComparisonContent({ searchParams }: Pick<PageProps<"/comparaison">, "searchParams">) {
  const params = await searchParams;
  const db = await getRequestDb();
  const teams = teamsInForce(await listTeams(db));
  const months = [...new Set(teams.map((t) => t.month))].sort().reverse();
  if (months.length === 0) {
    return (
      <>
        <PageHeader title={TITLE} />
        <EmptyState
          icon={Scale}
          title="Aucune équipe à comparer"
          description="Importez le fichier des équipes du mois (une colonne DSM par superviseur) dans Autres équipes."
          action={{ label: "Importer le fichier", href: "/equipes" }}
        />
      </>
    );
  }

  const requested = monthParam(params);
  const month = requested && months.includes(requested) ? requested : months[0];
  // My team first, then the others in the order of their file.
  const ofMonth = teams.filter((t) => t.month === month).sort((a, b) => Number(b.mine) - Number(a.mine));
  const compared: ComparedTeam[] = [];
  let lastDay: string | undefined;
  for (const team of ofMonth) {
    const view = await getTeamView(db, team.key);
    if (!view) continue;
    lastDay = view.sales.coveredDays.at(-1) ?? lastDay;
    compared.push({
      key: team.key,
      name: team.supervisor,
      mine: team.mine,
      people: view.people,
      missing: view.missing.length,
      // As on the dashboard: prepaid and services left out, PSP in two columns.
      data: detailData(withoutTypes(view.sales, sideOfferIds(view.sales.types))),
      objectives: objectivesView(view.report),
    });
  }
  const comparison = compareTeams(compared);
  const monthName = formatMonth(month).replace(/^./, (c) => c.toUpperCase());

  return (
    <>
      <PageHeader
        title={TITLE}
        description={`${monthName} · mon équipe et celles des autres superviseurs`}
        actions={<MonthNav month={month} months={months} params={params} />}
      />
      <PendingFrame>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <Info className="size-3.5 shrink-0" aria-hidden />
          Chaque équipe est comptée de la même façon : les ventes de ses personnes (fichier des équipes), où qu&apos;elles soient faites
          {lastDay ? ` (${formatSpan(month, lastDay)})` : "."}
        </p>
        <SalesComparison comparison={comparison} month={month} />
        {comparison.objectives && <ObjectivesComparison objectives={comparison.objectives} month={month} />}
      </PendingFrame>
    </>
  );
}

function ComparisonSkeleton() {
  return (
    <>
      <PageHeader title={TITLE} />
      <Skeleton className="h-72 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </>
  );
}
