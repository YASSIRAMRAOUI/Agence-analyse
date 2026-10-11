"use server";

import { z } from "zod";
import { formValues, requiredText, runAction, runFormAction } from "@/lib/form-action";
import type { FormState } from "@/lib/form-state";
import { removeAgency, saveAgency } from "./service";

const agencySchema = z.object({
  code: requiredText("Le code POS est obligatoire.", 40),
  name: requiredText("Le nom est obligatoire."),
});

/** Adds (`id` null) or updates one of the user's agencies. */
export async function saveAgencyAction(id: number | null, _previous: FormState, formData: FormData): Promise<FormState> {
  return runFormAction(agencySchema, formValues(formData, ["code", "name"]), async (data, db) => {
    await saveAgency(db, id, data);
    return id == null ? "Agence ajoutée." : "Agence enregistrée.";
  });
}

export async function removeAgencyAction(id: number): Promise<FormState> {
  return runAction(async (db) => {
    const outcome = await removeAgency(db, id);
    return outcome === "deleted" ? "Agence supprimée." : "Agence retirée de vos agences ; ses commandes restent dans les rapports.";
  });
}
