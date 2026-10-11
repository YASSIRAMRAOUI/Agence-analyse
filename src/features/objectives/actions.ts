"use server";

import { runAction } from "@/lib/form-action";
import type { FormState } from "@/lib/form-state";
import { formatMonth } from "@/lib/format";
import { deleteObjectivesUpload } from "./service";

/** Deletes an objectives upload; its month goes back to the previous upload. */
export async function deleteObjectivesUploadAction(id: number): Promise<FormState> {
  return runAction(async (db) => {
    const { month, restored } = await deleteObjectivesUpload(db, id);
    return restored
      ? `Import supprimé : les objectifs de ${formatMonth(month)} sont ceux de l'import précédent.`
      : `Import supprimé : ${formatMonth(month)} n'a plus d'objectifs.`;
  });
}
