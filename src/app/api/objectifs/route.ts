import { getRequestDb } from "@/db/request";
import { runObjectivesImport } from "@/features/objectives/service";
import { isIsoDate } from "@/lib/dates";

const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Uploads the objectives workbook of a month (multipart fields `file`, a
 * .xlsx, and `month`, YYYY-MM). `?dryRun=1` analyses it without saving anything.
 */
export async function POST(request: Request) {
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ ok: false, error: "Requête invalide : formulaire attendu." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ ok: false, error: "Aucun fichier reçu." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ ok: false, error: "Fichier trop volumineux (20 Mo maximum)." }, { status: 413 });
  }
  const month = `${String(form.get("month") ?? "")}-01`;
  if (!/^20\d{2}-\d{2}-01$/.test(month) || !isIsoDate(month)) {
    return Response.json({ ok: false, error: "Choisissez le mois de ces objectifs." }, { status: 400 });
  }

  const db = await getRequestDb();
  const outcome = await runObjectivesImport(db, { file: Buffer.from(await file.arrayBuffer()), fileName: file.name, month }, { dryRun });
  return Response.json(outcome, { status: outcome.ok ? 200 : 422 });
}
