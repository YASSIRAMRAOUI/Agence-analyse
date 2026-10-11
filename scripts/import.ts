/**
 * Imports report exports from the command line, with the same checks as the
 * web page:
 *
 *   npm run import -- exports/2026-09-*.txt
 *   npm run import -- --dry-run export.txt
 *
 * With the embedded database, stop `npm run dev` first (one process at a time).
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { openDatabase } from "@/db/client";
import { decodeTextFile } from "@/features/imports/decode";
import { runImport } from "@/features/imports/service";
import { formatMoney } from "@/lib/format";

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const files = args.filter((a) => !a.startsWith("--"));
  if (files.length === 0) {
    console.error("Usage : npm run import -- [--dry-run] <fichier.txt> [autres fichiers…]");
    process.exit(1);
  }

  // Oldest export first, so that each day ends up with its most recent capture.
  const sorted = files.map((f) => ({ file: f, mtime: statSync(f).mtime })).sort((a, b) => a.mtime.getTime() - b.mtime.getTime());
  const handle = await openDatabase({
    url: process.env.DATABASE_URL || undefined,
    dataDir: process.env.PGLITE_DATA_DIR || undefined,
    seed: true,
  });
  let failures = 0;
  try {
    for (const { file, mtime } of sorted) {
      const bytes = readFileSync(file);
      const outcome = await runImport(
        handle.db,
        { content: decodeTextFile(bytes), fileName: path.basename(file), fileSize: bytes.length, capturedAt: mtime },
        { dryRun },
      );
      if (!outcome.ok) {
        failures++;
        console.error(`✗ ${file} : ${outcome.error}`);
        continue;
      }
      const p = outcome.preview;
      const period = p.period ? (p.period.start === p.period.end ? p.period.start : `${p.period.start} → ${p.period.end}`) : "?";
      if (p.duplicateOf) {
        console.log(`= ${file} : déjà importé (import n°${p.duplicateOf.id})`);
        continue;
      }
      const s = p.stats!;
      const failed = p.checks.filter((c) => !c.ok).map((c) => `${c.label} ${c.actual}≠${c.expected}`);
      console.log(
        `${dryRun ? "~" : "✓"} ${file} : ${period}, ${p.rowCount} commandes, ${formatMoney(p.totalAmountCents)} — ` +
          `${s.inserted} nouvelles, ${s.updated} mises à jour, ${s.removed} retirées, ${s.restored} rétablies` +
          (failed.length ? ` ⚠ ${failed.join(", ")}` : ""),
      );
      for (const w of [...p.warnings, ...p.rowIssues.map((i) => `ligne ${i.row} : ${i.message}`)]) console.log(`    ⚠ ${w}`);
    }
  } finally {
    await handle.close();
  }
  if (dryRun) console.log("(simulation : rien n'a été enregistré)");
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
