import { parseIso } from "./dates";

const integer = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const decimal1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyRound = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });

export function formatNumber(value: number): string {
  return integer.format(value);
}

export function formatDecimal(value: number): string {
  return decimal1.format(value);
}

/** Amount stored in centimes, written like Salesforce: "MAD 1 249,50" (or "MAD 12,9 k" when compact). */
export function formatMoney(cents: number | null | undefined, options: { compact?: boolean; round?: boolean } = {}): string {
  if (cents == null) return "—";
  const value = cents / 100;
  if (options.compact && Math.abs(value) >= 10_000) return `MAD ${compact.format(value)}`;
  return `MAD ${(options.round || options.compact ? moneyRound : money).format(value)}`;
}

export function formatPercent(ratio: number, signed = false): string {
  const pct = Math.round(ratio * 100);
  return `${signed && pct > 0 ? "+" : ""}${integer.format(pct)} %`;
}

const dateFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
const longFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric" });
const weekdayLongFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const monthFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });
// No explicit time zone: the runtime's clock. Render timestamps with
// <LocalDateTime> so that they are formatted by the viewer's browser.
const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "2026-09-20" → "20/09/2026" */
export const formatDate = (iso: string) => dateFmt.format(parseIso(iso));
/** "2026-09-20" → "dimanche 20 septembre 2026" */
export const formatDateLong = (iso: string) => longFmt.format(parseIso(iso));
/** "2026-09-20" → "20 sept." */
export const formatDayShort = (iso: string) => shortFmt.format(parseIso(iso));
/** "2026-09-20" → "dim. 20" */
export const formatWeekday = (iso: string) => weekdayFmt.format(parseIso(iso));
/** "2026-09-20" → "dim. 20 sept." */
export const formatWeekdayLong = (iso: string) => weekdayLongFmt.format(parseIso(iso));
/** "2026-09-20" → "septembre 2026" */
export const formatMonth = (iso: string) => monthFmt.format(parseIso(iso));

export function formatDateTime(value: Date | string): string {
  return dateTimeFmt.format(typeof value === "string" ? new Date(value) : value);
}

export function formatRange(from: string, to: string): string {
  return from === to ? formatDate(from) : `${formatDate(from)} → ${formatDate(to)}`;
}

/** 0 → "le jour même", 1 → "1 jour", n → "n jours". */
export function formatDayCount(days: number): string {
  if (days <= 0) return "le jour même";
  return days === 1 ? "1 jour" : `${integer.format(days)} jours`;
}

/** Relative change, or null when there is no basis for comparison. */
export function relativeChange(current: number, previous: number | null | undefined): number | null {
  if (previous == null || previous === 0) return null;
  return (current - previous) / previous;
}
