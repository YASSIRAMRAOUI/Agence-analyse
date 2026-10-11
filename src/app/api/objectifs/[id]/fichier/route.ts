import { getRequestDb } from "@/db/request";
import { getObjectivesFile } from "@/features/objectives/service";

/** Downloads the workbook of an objectives upload, as it was sent. */
export async function GET(_request: Request, context: RouteContext<"/api/objectifs/[id]/fichier">) {
  const { id } = await context.params;
  const importId = Number(id);
  if (!Number.isInteger(importId) || importId <= 0) return new Response("Import introuvable.", { status: 404 });
  const file = await getObjectivesFile(await getRequestDb(), importId);
  if (!file) return new Response("Import introuvable.", { status: 404 });
  const name = file.fileName ?? `objectifs-${importId}.xlsx`;
  return new Response(new Uint8Array(file.content), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
}
