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
import { ShareDonut } from "@/features/dashboard/components/share-donut";
import {
  designationRows,
  detailData,
  forfaitView,
  formatSpan,
  objectivesView,
  periodViews,
  shares,
  sideOfferIds,
} from "@/features/dashboard/view";
import { ObjectivesUploader } from "@/features/objectives/components/objectives-uploader";
import { breakdown, designationCounts, summarize, withoutTypes } from "@/features/sales/pivot";
import { TeamPicker } from "@/features/teams/components/team-picker";
import { getTeamView, listTeamUploads, teamsInForce } from "@/features/teams/service";
import { DASH } from "@/features/tracking/display";
import { formatNumber } from "@/lib/format";
import { intParam, monthParam } from "@/lib/search-params";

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
  const teams = teamsInForce(await listTeamUploads(db));
  const uploader = <ObjectivesUploader endpoint="/api/equipes" page="/equipes" title="Importer le fichier d'une équipe" />;
  const header = (actions?: React.ReactNode) => (
    <PageHeader title={TITLE} description="Ce qu'a fait l'équipe d'un autre superviseur, d'après le rapport quotidien." actions={actions} />
  );

  if (teams.length === 0) {
    return (
      <>
        {header()}
        {uploader}
        <EmptyState icon={UsersRound} title="Aucune équipe" description="Importez le fichier d'équipe d'un superviseur (même format que les objectifs)." />
      </>
    );
  }

  // The team asked for; else the latest file of the month asked for (just uploaded); else the latest file.
  const requested = intParam(params, "equipe");
  const month = monthParam(params);
  const team = teams.find((t) => t.id === requested) ?? teams.find((t) => t.month === month) ?? teams[0];
  const view = await getTeamView(db, team.id);
  const picker = <TeamPicker teams={teams} value={team.id} params={params} />;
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
        <section className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <DetailTable
            month={view.month}
            views={{
              forfait: forfaitView(summarize(byForfait), byForfait.types),
              day: periodViews(byForfait, "day"),
              week: periodViews(byForfait, "week"),
            }}
          />
          <div className="relative xl:min-h-[24rem]">
            <ShareDonut
              className="xl:absolute xl:inset-0"
              month={view.month}
              shares={shares(breakdown(data, null))}
              rows={designationRows(designationCounts(data, null))}
            />
          </div>
        </section>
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
