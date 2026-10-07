import { getRequestDb } from "@/db/request";
import { decodeTextFile } from "@/features/imports/decode";
import { runImport } from "@/features/imports/service";
import { isIsoDate } from "@/lib/dates";

const MAX_BYTES = 20 * 1024 * 1024;
/** Rows sent back for the preview table. */
const PREVIEW_ROWS = 300;

/**
 * Uploads one report export (multipart field `file`, or `text` for pasted
 * content). `?dryRun=1` analyses it without saving anything.
 * Optional fields: `capturedAt` (ms since epoch, when the export was saved),
 * `periodStart` / `periodEnd` (YYYY-MM-DD, when the export does not state its dates).
 */
export async function POST(request: Request) {
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ ok: false, fileName: null, error: "Requête invalide : formulaire attendu." }, { status: 400 });
  }

  const file = form.get("file");
  const text = form.get("text");
  let content: string;
  let fileName: string | null;
  let fileSize: number;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) {
      return Response.json({ ok: false, fileName: file.name, error: "Fichier trop volumineux (20 Mo maximum)." }, { status: 413 });
    }
    content = decodeTextFile(new Uint8Array(await file.arrayBuffer()));
    fileName = file.name;
    fileSize = file.size;
  } else if (typeof text === "string" && text.trim()) {
    content = text;
    fileName = null;
    fileSize = new TextEncoder().encode(text).length;
  } else {
    return Response.json({ ok: false, fileName: null, error: "Aucun fichier ni texte reçu." }, { status: 400 });
  }

  const now = Date.now();
  const capturedMs = Number(form.get("capturedAt"));
  const capturedAt = new Date(Number.isFinite(capturedMs) && capturedMs > 0 && capturedMs <= now ? capturedMs : now);
  const start = form.get("periodStart");
  const end = form.get("periodEnd");
  const periodOverride =
    isIsoDate(start) && isIsoDate(end) ? (start <= end ? { start, end } : { start: end, end: start }) : null;

  const db = await getRequestDb();
  const outcome = await runImport(db, { content, fileName, fileSize, capturedAt, periodOverride }, { dryRun });
  if (!outcome.ok) return Response.json(outcome, { status: 422 });
  return Response.json({
    ...outcome,
    preview: { ...outcome.preview, records: outcome.preview.records.slice(0, PREVIEW_ROWS) },
  });
}
