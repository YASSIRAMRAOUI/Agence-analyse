import { createHash } from "node:crypto";

/**
 * Decodes an uploaded text file. Browsers save exports as UTF-8, but a file
 * re-saved with Notepad may be UTF-16 or Windows-1252, so detect those too.
 */
export function decodeTextFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Line endings and BOM do not change the content: hash a normalised form. */
export function normalizeContent(text: string): string {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function contentHash(text: string): string {
  return createHash("sha256").update(normalizeContent(text)).digest("hex");
}
