/** Removes diacritics: "Numéro" → "Numero". */
export function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Converts non-breaking / thin spaces to plain spaces, collapses runs and trims. */
export function cleanSpaces(value: string): string {
  return value
    .replace(/[\u00a0\u202f\u2007\u2009\u200a]/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Case, accent and whitespace-insensitive form used to compare labels. */
export function normalizeLabel(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[\s\u00a0\u202f]+/g, " ")
    .trim();
}

/** Stable key for people / entity names: "Otman El-bzoq" → "OTMAN EL-BZOQ". */
export function nameKey(value: string): string {
  return stripAccents(cleanSpaces(value)).toUpperCase();
}
