"use client";

import { Copy, TriangleAlert } from "lucide-react";
import { LocalDateTime } from "@/components/local-date-time";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ObjectivesPreview } from "../service";
import { ObjectivesGrid } from "./objectives-grid";

/** "1 utilisateur", "13 utilisateurs". */
export function plural(count: number, one: string, many: string): string {
  return `${formatNumber(count)} ${count > 1 ? many : one}`;
}

/** What saving an analysed workbook will do. `stale` while it is being analysed again (another month). */
export function ObjectivesPreviewPanel({ preview, stale = false }: { preview: ObjectivesPreview; stale?: boolean }) {
  const created = preview.rows.filter((row) => row.isNew).length;
  return (
    // `min-w-0` here and on the details: the table scrolls inside them instead of widening the card.
    <div className={cn("grid min-w-0 gap-3 text-sm transition-opacity", stale && "opacity-60")} aria-busy={stale}>
      <div className="grid gap-1">
        <p>
          <span className="font-medium">{plural(preview.rows.length, "utilisateur", "utilisateurs")}</span>
          {created > 0 && `, dont ${plural(created, "nouveau", "nouveaux")}`}
          <span className="text-muted-foreground wrap-anywhere"> · feuille « {preview.sheet} »</span>
        </p>
        {preview.ignored > 0 && (
          <p className="text-muted-foreground">
            {plural(preview.ignored, "ligne d'une autre agence ignorée", "lignes d'autres agences ignorées")}
          </p>
        )}
        {preview.replaces && (
          <p className="text-muted-foreground">
            Remplace l&apos;import du <LocalDateTime value={preview.replaces.importedAt} />
          </p>
        )}
      </div>

      <ul className="flex flex-wrap gap-1.5" aria-label="Objectifs trouvés">
        {preview.columns.map((name) => (
          <li key={name} className="flex">
            <Badge variant="secondary" className="font-normal">
              {name}
            </Badge>
          </li>
        ))}
      </ul>

      {preview.duplicateOf && (
        <p className="flex items-center gap-2">
          <Copy className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          Ce fichier est déjà l&apos;import en vigueur pour ce mois : rien à enregistrer.
        </p>
      )}

      {preview.warnings.length > 0 && (
        <Alert>
          <TriangleAlert />
          <AlertTitle>À vérifier</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {preview.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <details className="min-w-0 rounded-lg border">
        <summary className="cursor-pointer px-3 py-2 font-medium select-none">Aperçu</summary>
        <div className="border-t p-3">
          <ObjectivesGrid
            columns={preview.columns}
            rows={preview.rows.map((row, i) => ({ key: i, agency: row.agency, seller: row.seller, isNew: row.isNew, values: row.values }))}
          />
        </div>
      </details>
    </div>
  );
}
