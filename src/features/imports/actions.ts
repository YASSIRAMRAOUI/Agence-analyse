"use server";

import { refresh } from "next/cache";
import { getDb } from "@/db/client";
import { deleteImport } from "./service";

/** Deletes an import and recomputes the orders it contributed to. */
export async function deleteImportAction(importId: number) {
  if (!Number.isInteger(importId) || importId <= 0) throw new Error("Import invalide.");
  const db = await getDb();
  const result = await deleteImport(db, importId);
  refresh();
  return result;
}
