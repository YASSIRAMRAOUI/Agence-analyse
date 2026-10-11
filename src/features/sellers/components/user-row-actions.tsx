"use client";

import { Merge, Pencil, Trash2 } from "lucide-react";
import { ConfirmAction } from "@/components/crud/confirm-action";
import { SelectField } from "@/components/crud/fields";
import { FormDialog } from "@/components/crud/form-dialog";
import { Button } from "@/components/ui/button";
import { mergeUsersAction, removeUserAction } from "@/features/sellers/actions";
import type { UserRow } from "@/features/sellers/service";
import { UserFormDialog, type AgencyChoice } from "./user-form-dialog";

const ICON_BUTTON = { variant: "ghost", size: "icon-sm", className: "text-muted-foreground" } as const;

/**
 * Edit, merge and delete buttons of a user's row. Each button is the trigger
 * of its own dialog, so focus comes back to it when the dialog closes.
 */
export function UserRowActions({ user, users, agencies }: { user: UserRow; users: UserRow[]; agencies: AgencyChoice[] }) {
  const canMerge = users.some((u) => u.id !== user.id);
  return (
    <div className="flex items-center justify-end">
      <UserFormDialog
        user={user}
        agencies={agencies}
        trigger={
          <Button {...ICON_BUTTON} aria-label={`Modifier ${user.name}`} title="Modifier">
            <Pencil />
          </Button>
        }
      />
      {canMerge && (
        <FormDialog
          trigger={
            <Button {...ICON_BUTTON} aria-label={`Fusionner ${user.name}`} title="Fusionner…">
              <Merge />
            </Button>
          }
          title={`Fusionner « ${user.name} »`}
          description="Ses commandes et ses objectifs passent à l'utilisateur choisi ; ce nom reste reconnu dans le rapport."
          action={mergeUsersAction.bind(null, user.id)}
          submitLabel="Fusionner"
        >
          {(errors) => (
            <SelectField
              name="targetId"
              label="Même personne que"
              options={users
                .filter((u) => u.id !== user.id)
                .map((u) => ({ value: u.id, label: u.agencyName ? `${u.name} · ${u.agencyName}` : u.name }))}
              emptyLabel="Choisir…"
              required
              error={errors.targetId}
            />
          )}
        </FormDialog>
      )}
      <ConfirmAction
        trigger={
          <Button {...ICON_BUTTON} aria-label={`Supprimer ${user.name}`} title="Supprimer">
            <Trash2 />
          </Button>
        }
        title={`Supprimer « ${user.name} » ?`}
        description="Ses commandes restent dans les rapports."
        action={removeUserAction.bind(null, user.id)}
      />
    </div>
  );
}
