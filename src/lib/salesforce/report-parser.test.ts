import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderReport, renderRow, type RenderCell } from "../../../tests/helpers/firefox-text";
import { parseSalesforceReport, ReportParseError, salesforceIdFromUrl, unwrap } from "./report-parser";

const FIXTURE = readFileSync(new URL("../../../tests/fixtures/commandes-distributeur-2026-09-20.txt", import.meta.url), "utf8");
const ROW_START = /^\d{5,}(?:\s|$)/;
const BASE = "https://inwi-b2c.my.site.com/SuperviseurCommercial/s/detail/";

describe("parseSalesforceReport — real export (anonymised)", () => {
  const report = parseSalesforceReport(FIXTURE);

  it("reads the page metadata", () => {
    expect(report.title).toBe("Commandes Distributeur Aujourd'hui");
    expect(report.reportId).toBe("00O4K000003jXwIUAU");
    expect(report.period).toEqual({
      start: "2026-09-20",
      end: "2026-09-20",
      label: "Aujourd'hui",
      field: "Date de début de la commande",
    });
    expect(report.summary).toEqual({
      recordCount: 7,
      totals: { "Avec portabilité": "0", "Total Montant": "MAD 743,00" },
    });
    expect(report.filters).toEqual([
      "Montrez-moi : Toutes les commandes",
      "Date de début de la commande : Aujourd'hui(20 sept. 2026 - 20 sept. 2026)",
    ]);
    expect(report.lockedFilters).toEqual([
      "Statut égal à Activation, Activée",
      "Canal égal à Point de vente",
      "Type de la commande égal à Acquisition, Migration",
      "Is Report Visible égal à Vrai",
      "Souscription: Statut égal à Active",
    ]);
    expect(report.warnings).toEqual([]);
  });

  it("rebuilds the 18 header labels across wrapped lines", () => {
    expect(report.columns).toEqual([
      "Numéro de commande",
      "Souscription: ICC",
      "Souscription: Numéro de la ligne",
      "Compte Client: Compte Client",
      "Type de la commande",
      "Avec portabilité",
      "Partenaire: Compte Client",
      "Offre",
      "Offre Souscription",
      "InwiB2C_Type_Offer",
      "Souscription: Type de l'offre",
      "Statut",
      "Date de début de la commande",
      "Mode de paiement",
      "Code de transaction",
      "Total Montant",
      "Créé par",
      "Type de migration",
    ]);
  });

  it("rebuilds every row, including links split across lines", () => {
    expect(report.rows).toHaveLength(7);
    expect(report.rows.every((r) => r.length === 18)).toBe(true);
    expect(report.rows.map((r) => r[0].text)).toEqual([
      "31000001", "31000002", "31000003", "31000004", "31000005", "31000006", "31000007",
    ]);
    expect(report.rows[0]).toEqual([
      { text: "31000001", url: `${BASE}801000000000001AAA` },
      { text: "892120000000000011" },
      { text: "212600000001" },
      { text: "ABDERRAHIM TAZIRI", url: `${BASE}001000000000C01AAA` },
      { text: "Migration" },
      { text: "faux" },
      { text: "Agences CPD06I1101 CPD06I1101 IWACO IVORY", url: `${BASE}001000000000A01AAA` },
      { text: "Forfait FLEXI 49dh 11GO+1H" },
      { text: "Forfait FLEXI 49dh 11GO+1H" },
      { text: "Cameleon" },
      { text: "Postpayée" },
      { text: "Activée" },
      { text: "20/09/2026" },
      { text: "-" },
      { text: "-" },
      { text: "MAD 49,00" },
      { text: "YOUSSEF HAMDAN" },
      { text: "Migration Prépayé Postpayé" },
    ]);
  });

  it("joins hyphenated words and names wrapped before a link", () => {
    const [, second, , fourth, fifth] = report.rows;
    expect(second[3]).toEqual({ text: "SOUFIAN BAKRI", url: `${BASE}001000000000C02AAA` });
    expect(second[16].text).toBe("SALMA El-hadi");
    expect(second[17].text).toBe("Migration Prépayé Postpayé Avec Identification");
    expect(fourth[6].text).toBe("Agences CPD06G0404 CPD06G0404 BENSAID, KHALID");
    expect(fourth[11].text).toBe("Activation");
    expect(fifth[6]).toEqual({
      text: "Agences CPD06B1505 Corner Shop Iwaco CPD06B1505",
      url: `${BASE}001000000000A05AAA`,
    });
  });

  it("reads the footer totals aligned with the columns", () => {
    expect(report.footer?.recordCount).toBe(7);
    expect(report.footer?.cells).toHaveLength(18);
    expect(report.footer?.cells[5]).toBe("0");
    expect(report.footer?.cells[15]).toBe("MAD 743,00");
  });

  it("matches the Firefox wrapping model used by the test generator", () => {
    const lines = FIXTURE.split("\n");
    const start = lines.findIndex((l) => l.startsWith("Numéro de commande"));
    const end = lines.findIndex((l) => l.startsWith("total général"));
    const regenerated = [
      ...renderRow(report.columns),
      ...report.rows.flatMap((r) => renderRow(r)),
      ...renderRow(report.footer!.cells),
    ];
    expect(regenerated).toEqual(lines.slice(start, end + 1));
  });
});

// ---------------------------------------------------------------------------
// Generated exports

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const FIRST = ["MOHAMED", "FATIMA ZAHRA", "ABDELLATIF", "SARA", "OTMAN", "IMANE", "YOUSSEF", "KHADIJA", "Ali"];
const LAST = ["EL-IDRISSI", "BENNANI", "El-bzoq", "AIT OUFKIR", "ZEROUAL", "BEN ABDELKRIM EL OUAZZANI", "Lahlou"];
const OFFERS = ["Forfait FLEXI 49dh 11GO+1H", "Forfait FLEXI 49dh RS", "Offre FTTH 20 Mbps", "Idar Duo 249 dhs", "Box 4G+ illimitée"];
const MIGRATIONS = ["-", "Migration Prépayé Postpayé", "Migration Prépayé Postpayé Avec Identification", "Migration Idar vers FTTH", ""];

function generateRows(seed: number, count: number): RenderCell[][] {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join("");
  return Array.from({ length: count }, (_, i) => {
    const code = `CPD06${pick(["B", "G", "I", "S"])}${digits(4)}`;
    return [
      { text: String(25_000_000 + i * 37), url: `${BASE}801a2000012v${digits(3)}AAE` },
      { text: `8921202${digits(11)}` },
      { text: `2126${digits(8)}` },
      { text: `${pick(FIRST)} ${pick(LAST)}`, url: `${BASE}001a2000012v${digits(3)}AA2` },
      { text: pick(["Migration", "Acquisition"]) },
      { text: pick(["faux", "vrai"]) },
      { text: `Agences ${code} ${pick(["PDV IWACO", "Corner Shop Iwaco", code])} ${pick(["IVORY", "B0688", "LABZOUR, RACHID"])}`, url: `${BASE}0014K00000PV3${digits(2)}QAL` },
      { text: pick(OFFERS) },
      { text: pick(OFFERS) },
      { text: pick(["Cameleon", "FTTH", "idar duo"]) },
      { text: pick(["Postpayée", "Prépayée"]) },
      { text: pick(["Activée", "Activation"]) },
      { text: `${String(1 + Math.floor(r() * 28)).padStart(2, "0")}/09/2026` },
      { text: pick(["-", "Espèces", "Carte bancaire"]) },
      { text: pick(["-", `TX-${digits(6)}`]) },
      { text: `MAD ${pick(["49,00", "249,00", "1 249,50"])}` },
      { text: `${pick(FIRST)} ${pick(LAST)}` },
      { text: pick(MIGRATIONS) },
    ];
  });
}

const COLUMNS = parseSalesforceReport(FIXTURE).columns;

describe("parseSalesforceReport — generated exports", () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))("round-trips random report #%i", (seed) => {
    const rows = generateRows(seed, 1 + (seed % 9));
    const text = renderReport({ title: "Commandes Distributeur Aujourd'hui", columns: COLUMNS, rows });
    const report = parseSalesforceReport(text, { rowStartPattern: ROW_START, expectedColumns: COLUMNS });
    expect(report.columns).toEqual(COLUMNS);
    expect(report.rows).toEqual(rows);
    expect(report.warnings).toEqual([]);
  });

  it("parses an unwrapped (copy/paste) table", () => {
    const rows = generateRows(99, 5).map((r) => r.map((c) => ({ text: c.text })));
    const text = renderReport({ title: "Commandes", columns: COLUMNS, rows, width: Infinity });
    const report = parseSalesforceReport(text, { rowStartPattern: ROW_START });
    expect(report.rows).toEqual(rows);
  });

  it("parses a report without any record", () => {
    const text = renderReport({ title: "Commandes Distributeur Aujourd'hui", columns: COLUMNS, rows: [] });
    const report = parseSalesforceReport(text, { expectedColumns: COLUMNS });
    expect(report.columns).toEqual(COLUMNS);
    expect(report.rows).toEqual([]);
    expect(report.footer?.recordCount).toBe(0);
  });

  it("handles a row whose last cell is empty", () => {
    const rows = generateRows(7, 3);
    rows[0][17] = { text: "" };
    rows[1][17] = { text: "" };
    const text = renderReport({ title: "Commandes", columns: COLUMNS, rows });
    expect(parseSalesforceReport(text, { rowStartPattern: ROW_START }).rows).toEqual(rows);
  });
});

describe("errors and helpers", () => {
  it("rejects a file without a table", () => {
    expect(() => parseSalesforceReport("Bonjour\nAucun tableau ici\n")).toThrow(ReportParseError);
  });

  it("rejects a table whose cell count does not match the columns", () => {
    const broken = FIXTURE.replace("Migration\tfaux\tAgences CPD06I1101", "Migration faux\tAgences CPD06I1101");
    expect(() => parseSalesforceReport(broken)).toThrow(/Structure du tableau incohérente/);
  });

  it("extracts Salesforce ids from record URLs", () => {
    expect(salesforceIdFromUrl(`${BASE}801000000000001AAA`)).toBe("801000000000001AAA");
    expect(salesforceIdFromUrl(`${BASE}801000000000001`)).toBe("801000000000001");
    expect(salesforceIdFromUrl("https://example.com/s/report/Report/Recent")).toBeNull();
    expect(salesforceIdFromUrl(undefined)).toBeNull();
  });

  it("unwraps soft line breaks", () => {
    expect(unwrap("Forfait FLEXI 49dh\n11GO+1H")).toBe("Forfait FLEXI 49dh 11GO+1H");
    expect(unwrap("OTMAN El-\nbzoq")).toBe("OTMAN El-bzoq");
    expect(unwrap("Prépayé -\nPostpayé")).toBe("Prépayé - Postpayé");
    expect(unwrap("X <https://a.b/s/\ndetail/1>")).toBe("X <https://a.b/s/detail/1>");
    expect(unwrap("\nCameleon")).toBe("Cameleon");
  });
});
