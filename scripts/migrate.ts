/**
 * Applies pending migrations (./drizzle) to the configured database.
 * The app also does this automatically on first use; this script is for
 * deployments that prefer an explicit step.
 */
import { openDatabase } from "@/db/client";

async function main() {
  const handle = await openDatabase({
    url: process.env.DATABASE_URL || undefined,
    dataDir: process.env.PGLITE_DATA_DIR || undefined,
    seed: true,
  });
  await handle.close();
  console.log(`Migrations appliquées (${handle.kind}).`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
