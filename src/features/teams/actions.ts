"use server";

import { runAction } from "@/lib/form-action";
import type { FormState } from "@/lib/form-state";
import { deleteTeamUpload } from "./service";

/** Deletes a team file. */
export async function deleteTeamUploadAction(id: number): Promise<FormState> {
  return runAction(async (db) => {
    await deleteTeamUpload(db, id);
    return "Fichier supprimé.";
  });
}
