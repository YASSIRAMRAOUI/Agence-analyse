"use server";

import { z } from "zod";
import { formValues, optionalId, optionalText, requiredId, requiredText, runAction, runFormAction } from "@/lib/form-action";
import type { FormState } from "@/lib/form-state";
import { attachUser, mergeUsers, removeUser, saveUser } from "./service";

const userSchema = z.object({
  name: requiredText("Le nom est obligatoire."),
  login: optionalText(200),
  agencyId: optionalId,
});

/** Creates (`id` null) or updates a user. */
export async function saveUserAction(id: number | null, _previous: FormState, formData: FormData): Promise<FormState> {
  return runFormAction(userSchema, formValues(formData, ["name", "login", "agencyId"]), async (data, db) => {
    await saveUser(db, id, data);
    return id == null ? "Utilisateur ajouté." : "Utilisateur enregistré.";
  });
}

const attachSchema = z.object({ userId: requiredId("Choisissez un utilisateur.") });

/** Associates the user chosen in the form to the agency. */
export async function attachUserAction(agencyId: number, _previous: FormState, formData: FormData): Promise<FormState> {
  return runFormAction(attachSchema, formValues(formData, ["userId"]), async (data, db) => {
    await attachUser(db, data.userId, agencyId);
    return "Utilisateur associé à l'agence.";
  });
}

/** Takes a user out of their agency; the user is kept. */
export async function detachUserAction(id: number): Promise<FormState> {
  return runAction(async (db) => {
    await attachUser(db, id, null);
    return "Utilisateur retiré de l'agence.";
  });
}

const mergeSchema = z.object({ targetId: requiredId("Choisissez l'utilisateur à conserver.") });

/** Merges the user `sourceId` into the one chosen in the form: the same person under two names. */
export async function mergeUsersAction(sourceId: number, _previous: FormState, formData: FormData): Promise<FormState> {
  return runFormAction(mergeSchema, formValues(formData, ["targetId"]), async (data, db) => {
    await mergeUsers(db, sourceId, data.targetId);
    return "Utilisateurs fusionnés.";
  });
}

export async function removeUserAction(id: number): Promise<FormState> {
  return runAction(async (db) => {
    const outcome = await removeUser(db, id);
    return outcome === "deleted" ? "Utilisateur supprimé." : "Utilisateur supprimé ; ses commandes restent dans les rapports.";
  });
}
