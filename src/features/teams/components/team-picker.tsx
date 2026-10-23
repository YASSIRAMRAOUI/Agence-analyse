"use client";

import { Trash2 } from "lucide-react";
import { ConfirmAction } from "@/components/crud/confirm-action";
import { NativeSelect } from "@/components/crud/fields";
import { useChosen, usePendingNavigation } from "@/components/navigation-pending";
import { Button } from "@/components/ui/button";
import { formatMonth } from "@/lib/format";
import type { SearchParams } from "@/lib/search-params";
import { deleteTeamUploadAction } from "../actions";

/** Chooses the team shown (a supervisor and a month), or deletes its file. */
export function TeamPicker({
  teams,
  value,
  params,
}: {
  teams: { id: number; supervisor: string; month: string }[];
  value: number;
  params: SearchParams;
}) {
  const { setParams } = usePendingNavigation();
  const [shown, setShown] = useChosen(value);
  const label = (t: { supervisor: string; month: string }) => `${t.supervisor} · ${formatMonth(t.month)}`;
  const current = teams.find((t) => t.id === value);

  return (
    <div className="flex items-center gap-1">
      <NativeSelect
        value={shown}
        onChange={(e) => {
          setShown(Number(e.target.value));
          setParams(params, { equipe: e.target.value, mois: null });
        }}
        aria-label="Équipe affichée"
        className="w-auto min-w-56"
      >
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {label(t)}
          </option>
        ))}
      </NativeSelect>
      {current && (
        <ConfirmAction
          trigger={
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" title="Supprimer" aria-label={`Supprimer ${label(current)}`}>
              <Trash2 />
            </Button>
          }
          title="Supprimer ce fichier ?"
          description={`${label(current)} : l'équipe ne sera plus affichée.`}
          action={deleteTeamUploadAction.bind(null, current.id)}
        />
      )}
    </div>
  );
}
