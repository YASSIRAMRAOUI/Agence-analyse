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

/** Letters and digits only, lower case: "I-DAR", "IDAR" and "i dar" are the same word. */
export function looseKey(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** Stable key for people / entity names: "Otman El-bzoq" → "OTMAN EL-BZOQ". */
export function nameKey(value: string): string {
  return stripAccents(cleanSpaces(value)).toUpperCase();
}

/**
 * Letters and digits of a name, sorted: the same person written in another
 * word order or spacing gets the same signature ("SARA Elalami" and
 * "EL ALAMI SARA"). Empty when the name has no letter or digit.
 */
export function nameSignature(value: string): string {
  return [...stripAccents(value).toUpperCase().replace(/[^A-Z0-9]/g, "")].sort().join("");
}

/** File-name friendly form: "K.TAZI" → "k-tazi", "Hors FLEXI" → "hors-flexi". */
export function slugify(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Words of a name, upper case without accents: "Élise El-Fassi" → ["ELISE", "EL", "FASSI"]. */
export function nameWords(value: string): string[] {
  return stripAccents(value)
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
}

/** Above this many words, only the same words in another order are recognised (not other spacings). */
const MAX_PERMUTED_WORDS = 6;

/** Every way of writing the words one after another without spaces. */
function joinedOrders(words: string[]): Set<string> {
  const out = new Set<string>();
  const walk = (rest: string[], prefix: string) => {
    if (rest.length === 0) out.add(prefix);
    rest.forEach((word, i) => walk([...rest.slice(0, i), ...rest.slice(i + 1)], prefix + word));
  };
  walk(words, "");
  return out;
}

/**
 * True when two names are the same words in another order or spacing
 * ("SARA Alami" / "ALAMI SARA", "Elalami Sara" / "SARA EL ALAMI"),
 * unlike names that merely share their letters ("AMINE" / "IMANE").
 */
export function sameNameWords(a: string, b: string): boolean {
  const signature = nameSignature(a);
  if (signature === "" || signature !== nameSignature(b)) return false;
  const [wordsA, wordsB] = [nameWords(a), nameWords(b)];
  if ([...wordsA].sort().join(" ") === [...wordsB].sort().join(" ")) return true;
  if (Math.max(wordsA.length, wordsB.length) > MAX_PERMUTED_WORDS) return false;
  const ordersB = joinedOrders(wordsB);
  for (const joined of joinedOrders(wordsA)) if (ordersB.has(joined)) return true;
  return false;
}
