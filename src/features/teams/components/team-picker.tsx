"use client";

import { Trash2 } from "lucide-react";
import { ConfirmAction } from "@/components/crud/confirm-action";
import { NativeSelect } from "@/components/crud/fields";
import { useChosen, usePendingNavigation } from "@/components/navigation-pending";
import { Button } from "@/components/ui/button";
import { formatMonth } from "@/lib/format";
import type { SearchParams } from "@/lib/search-params";
import { deleteTeamUploadAction } from "../actions";

interface PickedTeam {
  key: string;
  uploadId: number;
  supervisor: string;
  month: string;
  fileName: string | null;
  /** Teams in the same file. */
  inFile: number;
}

/** Chooses the team shown (a supervisor and a month), or deletes the file it comes from. */
export function TeamPicker({ teams, value, params }: { teams: PickedTeam[]; value: string; params: SearchParams }) {
  const { setParams } = usePendingNavigation();
  const [shown, setShown] = useChosen(value);
  const label = (t: { supervisor: string; month: string }) => `${t.supervisor} · ${formatMonth(t.month)}`;
  const current = teams.find((t) => t.key === value);

  return (
    <div className="flex items-center gap-1">
      <NativeSelect
        value={shown}
        onChange={(e) => {
          setShown(e.target.value);
          setParams(params, { equipe: e.target.value, mois: null });
        }}
        aria-label="Équipe affichée"
        className="w-auto min-w-56"
      >
        {teams.map((t) => (
          <option key={t.key} value={t.key}>
            {label(t)}
          </option>
        ))}
      </NativeSelect>
      {current && (
        <ConfirmAction
          trigger={
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" title="Supprimer le fichier" aria-label={`Supprimer le fichier de ${label(current)}`}>
              <Trash2 />
            </Button>
          }
          title="Supprimer ce fichier ?"
          description={
            <span className="wrap-anywhere">
              « {current.fileName ?? "Fichier sans nom"} », {formatMonth(current.month)} :{" "}
              {current.inFile > 1 ? `ses ${current.inFile} équipes ne seront plus affichées.` : "l'équipe ne sera plus affichée."}
            </span>
          }
          action={deleteTeamUploadAction.bind(null, current.uploadId)}
        />
      )}
    </div>
  );
}
