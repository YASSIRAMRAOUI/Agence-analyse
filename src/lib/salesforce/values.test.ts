import { describe, expect, it } from "vitest";
import {
  emptyToNull,
  monthFromName,
  parseBoolean,
  parseDate,
  parseInteger,
  parseLocaleNumber,
  parseMoney,
} from "./values";

describe("parseLocaleNumber", () => {
  it.each([
    ["49,00", 49],
    ["743", 743],
    ["1 234,56", 1234.56],
    ["1\u202f234,56", 1234.56],
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["1,234,567", 1234567],
    ["-12,5", -12.5],
    ["(12,5)", -12.5],
  ])("%s → %s", (input, expected) => {
    expect(parseLocaleNumber(input)).toBe(expected);
  });

  it("rejects text", () => {
    expect(parseLocaleNumber("abc")).toBeNull();
    expect(parseLocaleNumber("")).toBeNull();
  });
});

describe("parseMoney", () => {
  it("reads Salesforce amounts in centimes", () => {
    expect(parseMoney("MAD 49,00")).toEqual({ cents: 4900, currency: "MAD" });
    expect(parseMoney("MAD\u00a01\u00a0249,50")).toEqual({ cents: 124950, currency: "MAD" });
    expect(parseMoney("249,00 MAD")).toEqual({ cents: 24900, currency: "MAD" });
    expect(parseMoney("49 DH")).toEqual({ cents: 4900, currency: "MAD" });
    expect(parseMoney("0,1")).toEqual({ cents: 10, currency: null });
  });

  it("treats placeholders as empty", () => {
    expect(parseMoney("-")).toBeNull();
    expect(parseMoney("")).toBeNull();
  });
});

describe("parseDate", () => {
  it.each([
    ["20/09/2026", "2026-09-20"],
    ["1/2/2026", "2026-02-01"],
    ["20/09/2026 14:05", "2026-09-20"],
    ["2026-09-20", "2026-09-20"],
    ["20 sept. 2026", "2026-09-20"],
    ["1er janv. 2027", "2027-01-01"],
    ["15 août 2026", "2026-08-15"],
    ["3 déc. 2026", "2026-12-03"],
  ])("%s → %s", (input, expected) => {
    expect(parseDate(input)).toBe(expected);
  });

  it("rejects impossible dates", () => {
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("20/13/2026")).toBeNull();
    expect(parseDate("bientôt")).toBeNull();
  });
});

describe("other values", () => {
  it("parses booleans in French and English", () => {
    expect(parseBoolean("faux")).toBe(false);
    expect(parseBoolean("Vrai")).toBe(true);
    expect(parseBoolean("true")).toBe(true);
    expect(parseBoolean("-")).toBeNull();
    expect(parseBoolean("peut-être")).toBeNull();
  });

  it("maps French month abbreviations", () => {
    expect(monthFromName("juin")).toBe(6);
    expect(monthFromName("juil.")).toBe(7);
    expect(monthFromName("mars")).toBe(3);
    expect(monthFromName("mai")).toBe(5);
    expect(monthFromName("févr.")).toBe(2);
  });

  it("normalises empty placeholders", () => {
    expect(emptyToNull(" - ")).toBeNull();
    expect(emptyToNull("Cameleon\u00a0 ")).toBe("Cameleon");
    expect(parseInteger("7")).toBe(7);
    expect(parseInteger("7,5")).toBeNull();
  });
});
