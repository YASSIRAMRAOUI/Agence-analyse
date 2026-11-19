/**
 * The user's team next to the other supervisors' teams of the month: sales by
 * forfait, per person, and against each team's objectives. Pure functions over
 * the teams' data, each team counted the same way (the sales of its people).
 */
import type { ObjectiveCell, ObjectivesView } from "@/features/dashboard/view";
import { summarize } from "@/features/sales/pivot";
import type { SalesData } from "@/features/sales/queries";
import { PACE_EXCEL_COLORS, paceStatus } from "@/features/tracking/status";
import { MUTED_COLOR, summaryLine, type ExcelCell, type ExcelRow } from "@/lib/excel";

export interface ComparedTeam {
  key: string;
  name: string;
  /** The user's own team: the others are compared with it. */
  mine: boolean;
  people: number;
  /** People of the file the daily report does not name yet (their sales count for 0). */
  missing: number;
  /** Its sales, offers split as in the detail table (`detailData`). */
  data: SalesData;
  objectives: ObjectivesView | null;
}

/** The highest and the lowest of a column, when the teams differ. */
export type Standing = "high" | "low" | null;

export interface ComparisonLine {
  key: string;
  name: string;
  mine: boolean;
  people: number;
  missing: number;
  /** One per column: each forfait, the total, then the sales per person. */
  values: (number | null)[];
  standings: Standing[];
  /** What the team did more (positive) or less than the user's team; null on the user's own line or without it. */
  versusMine: (number | null)[];
}

export interface Comparison {
  /** Forfaits, then « Total » and « Par personne ». */
  columns: { key: string; label: string }[];
  lines: ComparisonLine[];
  /** The main objectives, team by team. */
  objectives: { columns: string[]; lines: { key: string; name: string; mine: boolean; cells: (ObjectiveCell | null)[] }[] } | null;
}

export function compareTeams(teams: readonly ComparedTeam[]): Comparison {
  // Every team's data comes from the same forfaits list: the same offers, in the same order.
  const types = teams[0]?.data.types ?? [];
  const columns = [...types.map((t) => ({ key: `t${t.id}`, label: t.name })), { key: "total", label: "Total" }, { key: "per-person", label: "Par personne" }];
  const values = teams.map((team) => {
    const summary = summarize(team.data);
    const counts = types.map((t) => summary.byType[t.id] ?? 0);
    return [...counts, summary.total, team.people > 0 ? summary.total / team.people : null];
  });
  const standings = values.map((row) =>
    row.map((value, c): Standing => {
      const column = values.map((r) => r[c]).filter((v): v is number => v != null);
      if (value == null || column.length < 2) return null;
      const [max, min] = [Math.max(...column), Math.min(...column)];
      if (max === min) return null;
      return value === max ? "high" : value === min ? "low" : null;
    }),
  );
  const mineAt = teams.findIndex((t) => t.mine);
  const lines = teams.map((team, i): ComparisonLine => ({
    key: team.key,
    name: team.name,
    mine: team.mine,
    people: team.people,
    missing: team.missing,
    values: values[i],
    standings: standings[i],
    versusMine: values[i].map((value, c) => {
      const own = mineAt < 0 || i === mineAt ? null : values[mineAt][c];
      return value == null || own == null ? null : value - own;
    }),
  }));
  return { columns, lines, objectives: objectivesOf(teams) };
}

/** Each team's month against its main objectives, matched by the objective's name. */
function objectivesOf(teams: readonly ComparedTeam[]): Comparison["objectives"] {
  const first = teams.find((t) => t.objectives)?.objectives;
  if (!first) return null;
  const columns = first.columns.filter((c) => c.main).map((c) => c.name);
  return {
    columns,
    lines: teams.map((team) => ({
      key: team.key,
      name: team.name,
      mine: team.mine,
      cells: columns.map((name) => {
        const view = team.objectives;
        const at = view ? view.columns.findIndex((c) => c.name === name) : -1;
        return view && at >= 0 ? view.total.cells[at] : null;
      }),
    })),
  };
}

const teamName = (line: { name: string; mine: boolean }) => (line.mine ? `${line.name} (moi)` : line.name);

/** The highest of a column in green, the lowest in red, as on screen. */
const STANDING_COLORS = { high: PACE_EXCEL_COLORS.good, low: PACE_EXCEL_COLORS.critical } as const;

/** The user's line on the tint of a summary line, so that it stands out among the others. */
const ownLine = (mine: boolean, row: ExcelRow): ExcelRow => (mine ? summaryLine("group", row) : row);

/**
 * The sales comparison as a sheet, coloured like the table on screen: one line
 * per team (the user's tinted), the highest of each column in green and the
 * lowest in red, then the gaps with the user's team, in grey.
 */
export function comparisonRows(comparison: Comparison): ExcelRow[] {
  const withGaps = comparison.lines.some((l) => l.versusMine.some((v) => v != null));
  const perPerson = comparison.columns.length - 1;
  // Sales per person keep one decimal.
  const number = (value: number, c: number) => (c === perPerson ? Math.round(value * 10) / 10 : value);
  const format = (c: number) => (c === perPerson ? { format: "0.0" } : {});
  return [
    ["Équipe", "Personnes", ...comparison.columns.map((c) => c.label), ...(withGaps ? comparison.columns.map((c) => `Écart ${c.label}`) : [])],
    ...comparison.lines.map((line) =>
      ownLine(line.mine, [
        teamName(line),
        line.people,
        ...line.values.map((v, c): ExcelCell => {
          const standing = line.standings[c];
          return { value: v == null ? null : number(v, c), ...format(c), ...(standing && { ...STANDING_COLORS[standing], bold: true }) };
        }),
        // A gap is information, not a verdict: grey, even at zero, and signed as on screen (+22, -1.5).
        ...(withGaps
          ? line.versusMine.map((v, c): ExcelCell => ({
              value: v == null ? null : number(v, c),
              format: c === perPerson ? "+0.0;-0.0;0" : "+0;-0;0",
              color: MUTED_COLOR,
            }))
          : []),
      ]),
    ),
  ];
}

/**
 * The objectives comparison as a sheet: for each objective, sales, objective
 * and projected rate, the rate in the colour of its status as in the app.
 */
export function comparisonObjectiveRows(objectives: NonNullable<Comparison["objectives"]>): ExcelRow[] {
  const rateColors = (rate: number | null) => {
    const status = paceStatus(rate);
    return status ? PACE_EXCEL_COLORS[status] : {};
  };
  return [
    ["Équipe", ...objectives.columns.flatMap((name) => [`${name} réalisé`, `${name} objectif`, `${name} TRO prévu`])],
    ...objectives.lines.map((line) =>
      ownLine(line.mine, [
        teamName(line),
        ...line.cells.flatMap((cell): ExcelCell[] => [
          { value: cell?.realised },
          { value: cell?.objective == null ? null : Math.round(cell.objective * 100) / 100 },
          { value: cell?.projectedRate, format: "0%", ...rateColors(cell?.projectedRate ?? null) },
        ]),
      ]),
    ),
  ];
}
