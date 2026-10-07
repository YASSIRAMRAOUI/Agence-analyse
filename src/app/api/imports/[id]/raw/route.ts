import { getRequestDb } from "@/db/request";
import { getImportRawContent } from "@/features/imports/queries";

/** Downloads the original text of an import, as it was uploaded. */
export async function GET(_request: Request, context: RouteContext<"/api/imports/[id]/raw">) {
  const { id } = await context.params;
  const importId = Number(id);
  if (!Number.isInteger(importId) || importId <= 0) return new Response("Import introuvable.", { status: 404 });
  const row = await getImportRawContent(await getRequestDb(), importId);
  if (!row) return new Response("Import introuvable.", { status: 404 });
  const name = row.fileName ?? `import-${importId}.txt`;
  return new Response(row.rawContent, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
}
