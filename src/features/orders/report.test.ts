import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderReport } from "../../../tests/helpers/firefox-text";
import { DatasetMismatchError, parseAgencyLabel, parseOrdersReport } from "./report";

const FIXTURE = readFileSync(new URL("../../../tests/fixtures/commandes-distributeur-2026-09-20.txt", import.meta.url), "utf8");

describe("parseOrdersReport", () => {
  const parsed = parseOrdersReport(FIXTURE);

  it("maps every row to a typed order", () => {
    expect(parsed.records).toHaveLength(7);
    expect(parsed.rowIssues).toEqual([]);
    expect(parsed.records[0]).toEqual({
      orderNumber: "31000001",
      sfId: "801000000000001AAA",
      url: "https://inwi-b2c.my.site.com/SuperviseurCommercial/s/detail/801000000000001AAA",
      icc: "892120000000000011",
      lineNumber: "212600000001",
      customerName: "ABDERRAHIM TAZIRI",
      customerSfId: "001000000000C01AAA",
      orderType: "Migration",
      withPortability: false,
      agencyLabel: "Agences CPD06I1101 CPD06I1101 IWACO IVORY",
      agencyCode: "CPD06I1101",
      agencyName: "IWACO IVORY",
      agencySfId: "001000000000A01AAA",
      offer: "Forfait FLEXI 49dh 11GO+1H",
      subscriptionOffer: "Forfait FLEXI 49dh 11GO+1H",
      offerFamily: "Cameleon",
      offerType: "Postpayée",
      status: "Activée",
      startDate: "2026-09-20",
      paymentMode: null,
      transactionCode: null,
      amountCents: 4900,
      currency: "MAD",
      createdBy: "YOUSSEF HAMDAN",
      migrationType: "Migration Prépayé Postpayé",
      extra: {},
    });
    expect(parsed.records.map((r) => r.agencyCode)).toEqual([
      "CPD06I1101", "CPD06B0202", "CPD06B0303", "CPD06G0404", "CPD06B1505", "CPD06S0606", "CPD06B0303",
    ]);
    expect(parsed.records[4].migrationType).toBeNull();
    expect(parsed.records[3].status).toBe("Activation");
  });

  it("checks the rows against the totals printed in the report", () => {
    expect(parsed.totalAmountCents).toBe(74_300);
    expect(parsed.period).toEqual({ start: "2026-09-20", end: "2026-09-20" });
    expect(parsed.checks).toEqual([
      { label: "Nombre d'enregistrements", expected: "7", actual: "7", ok: true },
      { label: "Total Montant", expected: "MAD 743,00", actual: "MAD 743,00", ok: true },
      { label: "Avec portabilité", expected: "0", actual: "0", ok: true },
    ]);
    expect(parsed.warnings).toEqual([]);
  });

  it("flags a total that does not match the rows", () => {
    const tampered = FIXTURE.replace(/(total général\(7 enregistrements\)[^\n]*)MAD 743,00/, "$1MAD 792,00");
    const amountCheck = parseOrdersReport(tampered).checks.find((c) => c.label === "Total Montant");
    expect(amountCheck).toEqual({ label: "Total Montant", expected: "MAD 792,00", actual: "MAD 743,00", ok: false });
  });

  it("keeps unknown columns and reports missing optional ones", () => {
    const parsedRows = parsed.report.rows;
    const columns = [...parsed.report.columns.filter((c) => c !== "Code de transaction"), "Région"];
    const rows = parsedRows.map((cells) => [...cells.filter((_, i) => i !== 14), { text: "Nord" }]);
    const result = parseOrdersReport(renderReport({ title: "Commandes", columns, rows }));
    expect(result.records[0].extra).toEqual({ Région: "Nord" });
    expect(result.records[0].transactionCode).toBeNull();
    expect(result.warnings).toEqual([
      "Colonne(s) absente(s) du fichier : « Code de transaction ».",
      "Nouvelle(s) colonne(s) conservée(s) telle(s) quelle(s) : « Région ».",
    ]);
  });

  it("rejects another report", () => {
    const other = renderReport({ title: "Autre", columns: ["Nom", "Ville"], rows: [["Ali", "Rabat"]] });
    expect(() => parseOrdersReport(other)).toThrow(DatasetMismatchError);
  });

  it("reports unreadable rows instead of failing the whole file", () => {
    const rows = parsed.report.rows.map((cells) => [...cells]);
    rows[1][12] = { text: "bientôt" };
    const result = parseOrdersReport(renderReport({ title: "Commandes", columns: parsed.report.columns, rows }));
    expect(result.records).toHaveLength(6);
    expect(result.rowIssues).toEqual([
      { row: 2, message: "Commande 31000002 : date de début illisible (« bientôt »)." },
    ]);
  });
});

describe("parseAgencyLabel", () => {
  it.each([
    ["Agences CPD06I1764 CPD06I1764 IWACO IVORY", "CPD06I1764", "IWACO IVORY"],
    ["Agences CPD06B0688 PDV IWACO B0688", "CPD06B0688", "PDV IWACO B0688"],
    ["Agences CPD06G0333 CPD06G0333 LABZOUR, RACHID", "CPD06G0333", "LABZOUR, RACHID"],
    ["Agences CPD06B1349 Corner Shop Iwaco CPD06B1349", "CPD06B1349", "Corner Shop Iwaco CPD06B1349"],
    ["Agences CPD06S0525", "CPD06S0525", "CPD06S0525"],
    ["Boutique Centre Ville", null, "Boutique Centre Ville"],
  ])("%s", (label, code, name) => {
    expect(parseAgencyLabel(label)).toEqual({ code, name });
  });
});
