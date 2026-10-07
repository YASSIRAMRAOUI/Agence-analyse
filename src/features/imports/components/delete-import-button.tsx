"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteImportAction } from "@/features/imports/actions";
import { formatNumber } from "@/lib/format";

export function DeleteImportButton({
  importId,
  label,
  redirectTo,
  compact = false,
}: {
  importId: number;
  label: string;
  /** Page to open after deletion (e.g. when deleting from the import's own page). */
  redirectTo?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      try {
        const result = await deleteImportAction(importId);
        const parts = [
          result.deleted && `${formatNumber(result.deleted)} commande(s) supprimée(s)`,
          result.updated && `${formatNumber(result.updated)} remise(s) à leur état précédent`,
          result.restored && `${formatNumber(result.restored)} rétablie(s)`,
        ].filter(Boolean);
        toast.success("Import supprimé", { description: parts.join(" · ") || undefined });
        if (redirectTo) router.push(redirectTo);
      } catch (error) {
        toast.error("Suppression impossible", { description: error instanceof Error ? error.message : undefined });
      }
    });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Supprimer ${label}`} disabled={pending}>
            <Trash2 />
          </Button>
        ) : (
          <Button variant="destructive" size="sm" disabled={pending}>
            <Trash2 data-icon="inline-start" /> Supprimer l&apos;import
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Supprimer cet import ?</AlertDialogTitle>
          <AlertDialogDescription>
            « {label} » et son historique de lignes seront supprimés. Les commandes sont recalculées à partir des autres imports :
            celles qui n&apos;apparaissent que dans ce fichier disparaissent. Les fiches agences ne sont pas modifiées.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction onClick={confirm} className="bg-destructive text-white hover:bg-destructive/90">
            Supprimer
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
