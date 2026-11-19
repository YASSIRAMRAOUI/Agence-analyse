import type { Metadata } from "next";
import { Suspense } from "react";
import { Info, UsersRound } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/kpi/stat-tile";
import { PendingFrame, PendingNavigationProvider } from "@/components/navigation-pending";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { getRequestDb } from "@/db/request";
import { DetailTable } from "@/features/dashboard/components/detail-table";
import { ObjectivesCard } from "@/features/dashboard/components/objectives-card";
import {
  detailData,
  forfaitView,
  formatSpan,
  objectivesView,
  periodViews,
  sideOfferIds,
} from "@/features/dashboard/view";
import { ObjectivesUploader } from "@/features/objectives/components/objectives-uploader";
import { summarize, withoutTypes } from "@/features/sales/pivot";
import { TeamPicker } from "@/features/teams/components/team-picker";
import { getTeamView, listTeams, teamsInForce } from "@/features/teams/service";
import { DASH } from "@/features/tracking/display";
import { formatNumber } from "@/lib/format";
import { monthParam, param } from "@/lib/search-params";

const TITLE = "Autres équipes";

export const metadata: Metadata = { title: TITLE };

export default function TeamsPage({ searchParams }: PageProps<"/equipes">) {
  return (
    <PendingNavigationProvider>
      <Suspense fallback={<TeamsSkeleton />}>
        <Teams searchParams={searchParams} />
      </Suspense>
    </PendingNavigationProvider>
  );
}

async function Teams({ searchParams }: Pick<PageProps<"/equipes">, "searchParams">) {
  const params = await searchParams;
  const db = await getRequestDb();
  // The user's own team is the dashboard's; this tab shows the others.
  const teams = teamsInForce(await listTeams(db)).filter((t) => !t.mine);
  const uploader = <ObjectivesUploader endpoint="/api/equipes" page="/equipes" title="Importer le fichier des équipes" />;
  const header = (actions?: React.ReactNode) => (
    <PageHeader title={TITLE} description="Ce qu'a fait l'équipe d'un autre superviseur, d'après le rapport quotidien." actions={actions} />
  );

  if (teams.length === 0) {
    return (
      <>
        {header()}
        {uploader}
        <EmptyState icon={UsersRound} title="Aucune équipe" description="Importez le fichier des équipes (même format que les objectifs, une colonne DSM par superviseur)." />
      </>
    );
  }

  // The team asked for; else the first team of the month asked for (a file just uploaded); else the latest.
  const requested = param(params, "equipe");
  const month = monthParam(params);
  const team = teams.find((t) => t.key === requested) ?? teams.find((t) => t.month === month) ?? teams[0];
  const view = await getTeamView(db, team.key);
  const picker = <TeamPicker teams={teams} value={team.key} params={params} />;
  if (!view) return header(picker);

  const data = withoutTypes(view.sales, sideOfferIds(view.sales.types));
  const byForfait = detailData(data);
  const objectives = objectivesView(view.report);
  const last = data.coveredDays.at(-1);

  return (
    <>
      {header(picker)}
      <PendingFrame>
        {view.missing.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Info className="size-3.5 shrink-0" aria-hidden />
            Absents du rapport quotidien (0 vente) : {view.missing.join(", ")}
          </p>
        )}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Ventes du mois" value={formatNumber(data.sales.length)} hint={last ? formatSpan(data.range.from, last) : DASH} />
          <StatTile label="Points de vente" value={formatNumber(data.agencies.length)} />
          <StatTile label="Utilisateurs" value={formatNumber(data.sellers.length)} />
          <StatTile label="Jours avec rapport" value={formatNumber(data.coveredDays.length)} />
        </section>
        <DetailTable
          month={view.month}
          views={{
            forfait: forfaitView(summarize(byForfait), byForfait.types),
            day: periodViews(byForfait, "day"),
            week: periodViews(byForfait, "week"),
          }}
        />
        {objectives && <ObjectivesCard view={objectives} month={view.month} />}
      </PendingFrame>
      {uploader}
    </>
  );
}

function TeamsSkeleton() {
  return (
    <>
      <PageHeader title={TITLE} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </>
  );
}
