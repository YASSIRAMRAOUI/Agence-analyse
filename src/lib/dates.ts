/**
 * Calendar dates are handled as ISO strings (YYYY-MM-DD) everywhere: report
 * days have no time or time zone, and strings compare and serialise safely.
 */

/** Time zone of the business, used on the server to turn timestamps into calendar days. */
export const APP_TIME_ZONE = process.env.APP_TIME_ZONE || "Africa/Casablanca";

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && ISO_RE.test(value) && toIso(parseIso(value)) === value;
}

/** Midnight UTC of an ISO date; only use with UTC getters/formatters. */
export function parseIso(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Calendar day of a timestamp in the business time zone. */
export function localIsoDate(date: Date, timeZone = APP_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function addDays(iso: string, days: number): string {
  return toIso(new Date(parseIso(iso).getTime() + days * DAY_MS));
}

/** Number of days from `from` to `to` (0 when equal). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseIso(to).getTime() - parseIso(from).getTime()) / DAY_MS);
}

export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonth(iso: string): string {
  const d = parseIso(startOfMonth(iso));
  return toIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

/** Same day-of-month `months` later/earlier, clamped to the month's last day. */
export function addMonths(iso: string, months: number): string {
  const d = parseIso(iso);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return toIso(target);
}

export interface DateRange {
  from: string;
  to: string;
}

/** The period of the same length immediately before `range`. */
export function previousPeriod(range: DateRange): DateRange {
  const length = daysBetween(range.from, range.to) + 1;
  const to = addDays(range.from, -1);
  return { from: addDays(to, -(length - 1)), to };
}

export function rangeLength(range: DateRange): number {
  return daysBetween(range.from, range.to) + 1;
}
