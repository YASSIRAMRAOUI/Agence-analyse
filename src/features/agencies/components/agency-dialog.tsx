"use client";

import { Plus } from "lucide-react";
import { TextField } from "@/components/crud/fields";
import { FormDialog } from "@/components/crud/form-dialog";
import { Button } from "@/components/ui/button";
import { saveAgencyAction } from "@/features/agencies/actions";

/** Adds one of the user's agencies, or edits `agency`. */
export function AgencyDialog({
  agency,
  trigger,
}: {
  agency?: { id: number; code: string | null; name: string };
  trigger: React.ReactNode;
}) {
  return (
    <FormDialog
      trigger={trigger}
      title={agency ? "Modifier l'agence" : "Ajouter une agence"}
      action={saveAgencyAction.bind(null, agency?.id ?? null)}
      submitLabel={agency ? "Enregistrer" : "Ajouter"}
    >
      {(errors) => (
        <>
          <TextField
            name="code"
            label="Code POS"
            defaultValue={agency?.code}
            error={errors.code}
            help="Tel qu'il figure dans le rapport quotidien, ex. CPD06B0868"
            required
            maxLength={40}
            autoComplete="off"
          />
          <TextField name="name" label="Nom" defaultValue={agency?.name} error={errors.name} required maxLength={200} autoComplete="off" />
        </>
      )}
    </FormDialog>
  );
}

export function AddAgencyButton() {
  return (
    <AgencyDialog
      trigger={
        <Button>
          <Plus data-icon="inline-start" /> Ajouter une agence
        </Button>
      }
    />
  );
}
