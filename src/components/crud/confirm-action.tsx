"use client";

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
import type { FormState } from "@/lib/form-state";

/** Asks for confirmation, runs a server action and shows its message (deletions, bulk changes). */
export function ConfirmAction({
  trigger,
  title,
  description,
  confirmLabel = "Supprimer",
  destructive = true,
  action,
}: {
  /** Element that opens the confirmation (a button). */
  trigger: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  action: () => Promise<FormState>;
}) {
  const [pending, startTransition] = useTransition();
  const confirm = () =>
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(result.message ?? "Fait.");
        else toast.error(result.message ?? "Action impossible.");
      } catch {
        toast.error("Action impossible.", { description: "Une erreur inattendue s'est produite." });
      }
    });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild disabled={pending}>
        {trigger}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={confirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
