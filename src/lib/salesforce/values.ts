import { cleanSpaces, stripAccents } from "@/lib/text";

/** Placeholders Salesforce prints for an empty cell. */
const EMPTY_VALUES = new Set(["", "-", "—", "–", "n/a"]);

export function emptyToNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const cleaned = cleanSpaces(value);
  return EMPTY_VALUES.has(cleaned.toLowerCase()) ? null : cleaned;
}

/**
 * Parses numbers written with French or English conventions:
 * "49,00", "1 234,56", "1.234,56", "1,234.56", "743".
 */
export function parseLocaleNumber(value: string): number | null {
  let s = value.replace(/[\s\u00a0\u202f']/g, "");
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  } else if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  }
  if (!/^\d[\d.,]*$/.test(s)) return null;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const decimal = lastComma > lastDot ? "," : ".";
    const thousands = decimal === "," ? "." : ",";
    s = s.split(thousands).join("").replace(decimal, ".");
  } else if (lastComma >= 0 || lastDot >= 0) {
    const sep = lastComma >= 0 ? "," : ".";
    const parts = s.split(sep);
    // A separator used once is a decimal mark; repeated, it groups thousands.
    s = parts.length > 2 ? parts.join("") : parts.join(".");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

export interface Money {
  /** Amount in hundredths of the currency unit (centimes for MAD). */
  cents: number;
  currency: string | null;
}

/** Parses "MAD 49,00", "49,00 MAD", "49 DH" or a bare number. */
export function parseMoney(value: string | null | undefined): Money | null {
  const v = emptyToNull(value);
  if (!v) return null;
  let currency: string | null = null;
  let numberPart = v;

  const prefix = /^([A-Z]{3})\s*(.+)$/.exec(v);
  const suffix = /^(.+?)\s*([A-Z]{3}|DHS?)$/i.exec(v);
  if (prefix) {
    currency = prefix[1];
    numberPart = prefix[2];
  } else if (suffix) {
    currency = /^dhs?$/i.test(suffix[2]) ? "MAD" : suffix[2].toUpperCase();
    numberPart = suffix[1];
  }
  const n = parseLocaleNumber(numberPart);
  if (n == null) return null;
  return { cents: Math.round(n * 100), currency };
}

export function parseInteger(value: string | null | undefined): number | null {
  const v = emptyToNull(value);
  if (!v) return null;
  const n = parseLocaleNumber(v);
  return n != null && Number.isInteger(n) ? n : null;
}

const TRUE_VALUES = new Set(["vrai", "true", "oui", "yes", "1", "✓", "✔"]);
const FALSE_VALUES = new Set(["faux", "false", "non", "no", "0", "✗", "×"]);

export function parseBoolean(value: string | null | undefined): boolean | null {
  const v = emptyToNull(value)?.toLowerCase();
  if (v == null) return null;
  if (TRUE_VALUES.has(v)) return true;
  if (FALSE_VALUES.has(v)) return false;
  return null;
}

const MONTH_PREFIXES: [string, number][] = [
  ["janv", 1], ["jan", 1],
  ["fevr", 2], ["fev", 2], ["feb", 2],
  ["mars", 3], ["mar", 3],
  ["avr", 4], ["apr", 4],
  ["mai", 5], ["may", 5],
  ["juin", 6], ["jun", 6],
  ["juil", 7], ["jul", 7],
  ["aout", 8], ["aug", 8],
  ["sep", 9],
  ["oct", 10],
  ["nov", 11],
  ["dec", 12],
];

/** "sept." → 9, "août" → 8, "Dec" → 12. */
export function monthFromName(name: string): number | null {
  const token = stripAccents(name).toLowerCase().replace(/\.$/, "");
  for (const [prefix, month] of MONTH_PREFIXES) {
    if (token.startsWith(prefix)) return month;
  }
  return null;
}

/** Builds an ISO date (YYYY-MM-DD), rejecting impossible dates such as 31/02. */
export function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Parses dates as Salesforce prints them in French: "20/09/2026",
 * "20/09/2026 14:05", "20 sept. 2026", or ISO "2026-09-20".
 */
export function parseDate(value: string | null | undefined): string | null {
  const v = emptyToNull(value);
  if (!v) return null;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[\sT]+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(v);
  if (m) return isoDate(+m[3], +m[2], +m[1]);
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[\sT].*)?$/.exec(v);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})(?:er)?\s+([^\s\d]+)\s+(\d{4})$/i.exec(v);
  if (m) {
    const month = monthFromName(m[2]);
    return month ? isoDate(+m[3], month, +m[1]) : null;
  }
  return null;
}
