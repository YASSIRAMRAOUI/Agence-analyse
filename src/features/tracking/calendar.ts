/**
 * Working-day calendar of a month ("Temps écoulé" in the Excel follow-up):
 * every pace figure (landing, projected rate, sales needed per day) depends on
 * the share of the month's working days already worked.
 */
import { addDays, endOfMonth, parseIso, startOfMonth } from "@/lib/dates";

export interface CalendarConfig {
  /** Days of the week that are not worked (0 = Sunday … 6 = Saturday). */
  weeklyOff: readonly number[];
  /** Public holidays (ISO dates). */
  holidays: ReadonlySet<string>;
}

/** Monday to Saturday, like the Excel follow-up (NETWORKDAYS.INTL with weekend code 11). */
export const DEFAULT_WEEKLY_OFF: readonly number[] = [0];

/** The calendar of the follow-up: Sunday off, no holiday list. */
export const WORKING_CALENDAR: CalendarConfig = { weeklyOff: DEFAULT_WEEKLY_OFF, holidays: new Set() };

export function isWorkingDay(day: string, calendar: CalendarConfig): boolean {
  return !calendar.weeklyOff.includes(parseIso(day).getUTCDay()) && !calendar.holidays.has(day);
}

/** Working days from `from` to `to`, both included (0 when `to` is before `from`). */
export function countWorkingDays(from: string, to: string, calendar: CalendarConfig): number {
  let count = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (isWorkingDay(day, calendar)) count++;
  }
  return count;
}

export interface MonthProgress {
  /** First and last day of the month. */
  start: string;
  end: string;
  /** Last day whose sales are counted; null when the month has no data yet. */
  asOf: string | null;
  /** Working days of the month. */
  total: number;
  /** Working days up to `asOf`, included. */
  worked: number;
  remaining: number;
  /** worked / total ("T.E"). */
  ratio: number;
}

/**
 * Progress of `month` when sales are known up to `asOf` (included). The Excel
 * sheet counts the working days before today; with data loaded up to
 * yesterday, both give the same figures.
 */
export function monthProgress(month: string, asOf: string | null, calendar: CalendarConfig): MonthProgress {
  const start = startOfMonth(month);
  const end = endOfMonth(month);
  const total = countWorkingDays(start, end, calendar);
  const known = asOf == null || asOf < start ? null : asOf > end ? end : asOf;
  const worked = known ? countWorkingDays(start, known, calendar) : 0;
  return { start, end, asOf: known, total, worked, remaining: total - worked, ratio: total > 0 ? worked / total : 0 };
}
