"use client";

import { Plus } from "lucide-react";
import { SelectField, TextField } from "@/components/crud/fields";
import { FormDialog } from "@/components/crud/form-dialog";
import { Button } from "@/components/ui/button";
import { saveUserAction } from "@/features/sellers/actions";
import type { UserRow } from "@/features/sellers/service";

/** A followed agency, as offered in the selects. */
export interface AgencyChoice {
  id: number;
  name: string;
}

/** Adds a user, or edits `user` when given: name, login and agency. */
export function UserFormDialog({
  user,
  agencies,
  trigger,
}: {
  user?: UserRow;
  agencies: AgencyChoice[];
  /** Button that opens the dialog. */
  trigger: React.ReactNode;
}) {
  return (
    <FormDialog
      trigger={trigger}
      title={user ? "Modifier l'utilisateur" : "Ajouter un utilisateur"}
      action={saveUserAction.bind(null, user?.id ?? null)}
      submitLabel={user ? "Enregistrer" : "Ajouter"}
    >
      {(errors) => (
        <>
          <TextField name="name" label="Nom & prénom" defaultValue={user?.name} error={errors.name} required maxLength={200} autoComplete="off" />
          <TextField name="login" label="Login" defaultValue={user?.login} error={errors.login} maxLength={200} autoComplete="off" />
          <SelectField
            name="agencyId"
            label="Agence"
            options={agencies.map((a) => ({ value: a.id, label: a.name }))}
            defaultValue={user?.agencyId}
            emptyLabel="Sans agence"
            error={errors.agencyId}
          />
        </>
      )}
    </FormDialog>
  );
}

export function AddUserButton({ agencies }: { agencies: AgencyChoice[] }) {
  return (
    <UserFormDialog
      agencies={agencies}
      trigger={
        <Button>
          <Plus data-icon="inline-start" /> Ajouter un utilisateur
        </Button>
      }
    />
  );
}
