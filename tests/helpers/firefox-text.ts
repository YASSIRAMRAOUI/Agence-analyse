/**
 * Test helper: renders report tables the way Firefox "Save Page As → Text"
 * does, so tests can generate realistic exports from plain data.
 *
 * Wrapping model (checked against a real export, see report-parser.test.ts):
 * a line is only wrapped once it exceeds 72 + 4 columns; it is then broken at
 * the last opportunity that keeps it within 72 columns — a space (dropped),
 * after a tab (kept), or after "/", "-", "?" directly followed by a letter.
 * Without such an opportunity the line is left long.
 */
export interface RenderCell {
  text: string;
  url?: string;
}

export const WRAP_WIDTH = 72;
const WRAP_BONUS = 4;

export function wrapLine(line: string, width = WRAP_WIDTH): string[] {
  const out: string[] = [];
  let rest = line;
  while (rest.length > width + WRAP_BONUS) {
    const cut = lastBreak(rest, width);
    if (!cut) break;
    out.push(cut.line);
    rest = cut.rest;
  }
  out.push(rest);
  return out;
}

function lastBreak(text: string, width: number): { line: string; rest: string } | null {
  let best: { line: string; rest: string } | null = null;
  for (let i = 1; i < text.length; i++) {
    const prev = text[i - 1];
    const next = text[i];
    let line: string | null = null;
    if (prev === " " && next !== " ") line = text.slice(0, i - 1);
    else if (prev === "\t") line = text.slice(0, i);
    else if ((prev === "/" || prev === "-" || prev === "?") && /\p{L}/u.test(next) && i >= 2 && /\S/.test(text[i - 2]))
      line = text.slice(0, i);
    if (line === null) continue;
    if (line.length > width) break;
    best = { line, rest: text.slice(i) };
  }
  return best;
}

export function renderCell(cell: RenderCell | string): string {
  if (typeof cell === "string") return cell;
  return cell.url ? `${cell.text} <${cell.url}>` : cell.text;
}

export function renderRow(cells: (RenderCell | string)[], width = WRAP_WIDTH): string[] {
  return wrapLine(cells.map(renderCell).join("\t"), width);
}

export interface RenderReportInput {
  title: string;
  columns: string[];
  rows: (RenderCell | string)[][];
  /** Footer aggregates by column index (column 0 holds the record count label). */
  footerTotals?: Record<number, string>;
  summary?: { label: string; value: string }[];
  periodLabel?: string;
  /** Wrap width; `Infinity` renders an unwrapped (copy/paste-like) table. */
  width?: number;
}

/** Renders a minimal but structurally faithful page export around the table. */
export function renderReport(input: RenderReportInput): string {
  const width = input.width ?? WRAP_WIDTH;
  const footer = input.columns.map((_, i) =>
    i === 0 ? `total général(${input.rows.length} enregistrements)` : (input.footerTotals?.[i] ?? ""),
  );
  const lines = [
    "Loading",
    "Chargement...",
    "Rapport",
    "",
    "",
    `  ${input.title}`,
    "",
    "Filtres",
    "",
    "Actualiser",
    "",
    ...(input.summary ?? [{ label: "Nombre total d'enregistrements", value: String(input.rows.length) }]).flatMap(
      ({ label, value }) => ["  *", `    ${label}`, `    ${value}`],
    ),
    "",
    "",
    "    Sans titre",
    "",
    ...renderRow(input.columns, width),
    ...input.rows.flatMap((r) => renderRow(r, width)),
    ...renderRow(footer, width),
    "",
    "Annuler",
    "",
    "",
    "    Filtres",
    "",
    "  *",
    "    Date de début de la commande ",
    `    ${input.periodLabel ?? "Aujourd'hui(20 sept. 2026 - 20 sept. 2026)"}`,
    "     <javascript:void(0);>",
    "",
    "",
    "      Filtres verrouillés",
    "",
    "  *",
    "    Statut égal à Activation, Activée",
    "",
    "",
    `Rapport: ${input.title}`,
    "",
  ];
  return lines.join("\n");
}
