/** Which indicator columns a view of the monthly follow-up shows. */
import type { Measure, MeasureSet, TrackingReport } from "./compute";

export const HOME_LABEL = "HOME";

/** Indicator columns of the report: the HOME total is addressed with `id` null. */
export interface ReportColumn {
  id: number | null;
  name: string;
  /** False for an indicator that only carries objectives (no counting rule): it has no sales to show. */
  tracked: boolean;
}

/**
 * Columns of the report: the tracked indicators (the main ones only on
 * request), HOME when it exists, then on request the objective-only indicators.
 */
export function reportColumns(report: TrackingReport, { mainOnly = false, withObjectiveOnly = false } = {}): ReportColumn[] {
  const columns: ReportColumn[] = report.indicators
    .filter((i) => i.tracked && (!mainOnly || i.isMain))
    .map((i) => ({ id: i.id, name: i.name, tracked: true }));
  if (report.hasHome) columns.push({ id: null, name: HOME_LABEL, tracked: true });
  if (withObjectiveOnly) {
    for (const i of report.indicators) if (!i.tracked) columns.push({ id: i.id, name: i.name, tracked: false });
  }
  return columns;
}

/**
 * Columns the detailed views lead with: the main indicators, or every tracked
 * one when none is flagged main. A main indicator that has objectives and no
 * way to count its sales comes last, untracked, rather than disappearing.
 */
export function leadColumns(report: TrackingReport): ReportColumn[] {
  const main = reportColumns(report, { mainOnly: true });
  const lead = main.some((c) => c.id != null) ? main : reportColumns(report);
  const uncounted = report.indicators.filter((i) => i.isMain && !i.tracked).map((i) => ({ id: i.id, name: i.name, tracked: false }));
  return [...lead, ...uncounted];
}

export function measureOf(set: MeasureSet, column: ReportColumn): Measure | null {
  return column.id == null ? set.home : (set.byIndicator[column.id] ?? null);
}
