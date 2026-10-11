"use server";

import { z } from "zod";
import { formValues, optionalText, requiredText, runAction, runFormAction } from "@/lib/form-action";
import type { FormState } from "@/lib/form-state";
import { removeForfait, saveForfait } from "./service";

const forfaitSchema = z.object({
  designation: requiredText("La désignation est obligatoire.", 300),
  type: requiredText("L'offre est obligatoire.", 100),
  plan: optionalText(100),
});

/** Creates (`id` null) or updates a line of the forfaits list. */
export async function saveForfaitAction(id: number | null, _previous: FormState, formData: FormData): Promise<FormState> {
  return runFormAction(forfaitSchema, formValues(formData, ["designation", "type", "plan"]), async (data, db) => {
    await saveForfait(db, id, data);
    return id == null ? "Forfait ajouté." : "Forfait enregistré.";
  });
}

export async function removeForfaitAction(id: number): Promise<FormState> {
  return runAction(async (db) => {
    await removeForfait(db, id);
    return "Forfait supprimé.";
  });
}
