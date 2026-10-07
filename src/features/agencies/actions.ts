"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { agencies } from "@/db/schema";

const optionalText = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === "" ? null : v));

const agencySchema = z.object({
  name: z.string().trim().min(1, "Le nom est obligatoire.").max(200),
  zone: optionalText,
  city: optionalText,
  manager: optionalText,
  phone: optionalText,
  monthlyTarget: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v.replace(/\s/g, ""));
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
        ctx.addIssue({ code: "custom", message: "L'objectif doit être un nombre entier positif." });
        return z.NEVER;
      }
      return n;
    }),
  notes: z
    .string()
    .trim()
    .max(5000)
    .transform((v) => (v === "" ? null : v)),
  isActive: z.boolean(),
});

export interface AgencyFormState {
  ok: boolean;
  message: string | null;
  errors: Partial<Record<keyof z.input<typeof agencySchema>, string>>;
}

export async function updateAgencyAction(agencyId: number, _prev: AgencyFormState, formData: FormData): Promise<AgencyFormState> {
  const parsed = agencySchema.safeParse({
    name: formData.get("name") ?? "",
    zone: formData.get("zone") ?? "",
    city: formData.get("city") ?? "",
    manager: formData.get("manager") ?? "",
    phone: formData.get("phone") ?? "",
    monthlyTarget: formData.get("monthlyTarget") ?? "",
    notes: formData.get("notes") ?? "",
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) {
    const errors: AgencyFormState["errors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof AgencyFormState["errors"];
      errors[key] ??= issue.message;
    }
    return { ok: false, message: "Certains champs sont invalides.", errors };
  }

  const db = await getDb();
  const updated = await db
    .update(agencies)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(agencies.id, agencyId))
    .returning({ id: agencies.id });
  if (updated.length === 0) return { ok: false, message: "Agence introuvable.", errors: {} };
  refresh();
  return { ok: true, message: "Fiche agence enregistrée.", errors: {} };
}
