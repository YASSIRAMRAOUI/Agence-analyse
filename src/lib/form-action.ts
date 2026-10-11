/**
 * Plumbing shared by server actions: validate the submitted values, run the
 * change, refresh the page, and turn failures into messages.
 * Server-only (imports the database); call it from "use server" files.
 */
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getDb, type Db } from "@/db/client";
import { UserError, type FormState } from "./form-state";

/** Validates `input` then runs `change`, which returns the confirmation message. */
export async function runFormAction<S extends z.ZodType>(
  schema: S,
  input: unknown,
  change: (data: z.output<S>, db: Db) => Promise<string>,
): Promise<FormState> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { ok: false, message: "Certains champs sont invalides.", errors };
  }
  return runAction((db) => change(parsed.data, db));
}

/**
 * Runs a change that takes no form (delete, bulk operation…). Never throws
 * for a database problem: actions are reachable by direct requests, and an
 * error thrown here would replace the page instead of showing a message.
 */
export async function runAction(change: (db: Db) => Promise<string>): Promise<FormState> {
  try {
    const message = await change(await getDb());
    refresh();
    return { ok: true, message, errors: {} };
  } catch (error) {
    // redirect() / notFound() inside a change are control flow, not failures.
    unstable_rethrow(error);
    if (error instanceof UserError) {
      return { ok: false, message: error.message, errors: error.field ? { [error.field]: error.message } : {} };
    }
    const code = sqlState(error);
    if (code === UNIQUE_VIOLATION) return { ok: false, message: "Cet élément existe déjà.", errors: {} };
    if (code === FOREIGN_KEY_VIOLATION) {
      return { ok: false, message: "Un élément lié n'existe plus : rechargez la page.", errors: {} };
    }
    console.error(error);
    return { ok: false, message: "Une erreur inattendue s'est produite. Réessayez.", errors: {} };
  }
}

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

/** PostgreSQL error code, as raised by pg and PGlite (possibly wrapped by Drizzle). */
function sqlState(error: unknown): string | null {
  for (let e = error as { code?: unknown; cause?: unknown } | null; e; e = e.cause as typeof e) {
    if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
  }
  return null;
}

// --- Field schemas for values read from a FormData (always strings) ----------

const blank = (v: string) => v.trim() === "";
const tooLong = (max: number) => `${max} caractères au maximum.`;

const WHOLE = /^\d+$/;
/** Largest PostgreSQL `integer`, the type of every id. */
const MAX_ID = 2_147_483_647;

/** `Number()` alone also reads "1e3", "0x1F" or "": only digits (and one decimal mark) are a number here. */
function parseNumber(value: string, pattern: RegExp): number {
  const text = value.replace(/\s/g, "");
  return pattern.test(text) ? Number(text.replace(",", ".")) : NaN;
}

/** Required one-line text. */
export const requiredText = (message: string, max = 200) => z.string().trim().min(1, message).max(max, tooLong(max));

/** Optional text: "" becomes null. */
export const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max, tooLong(max))
    .transform((v) => (v === "" ? null : v));

/** Optional reference to another record (a select): "" becomes null. */
export const optionalId = z.string().transform((v, ctx) => {
  if (blank(v)) return null;
  const id = parseNumber(v, WHOLE);
  if (!(id > 0 && id <= MAX_ID)) {
    ctx.addIssue({ code: "custom", message: "Choix invalide." });
    return z.NEVER;
  }
  return id;
});

export const requiredId = (message: string) =>
  optionalId.refine((v): v is number => v != null, message) as unknown as z.ZodType<number, string>;

/** Reads form fields as the strings the schemas above expect. */
export function formValues<K extends string>(formData: FormData, names: readonly K[]): Record<K, string> {
  return Object.fromEntries(names.map((name) => [name, String(formData.get(name) ?? "")])) as Record<K, string>;
}

