import { describe, expect, it } from "vitest";
import { writeXlsx, type XlsxCell } from "../../../tests/helpers/xlsx";
import { ObjectivesFormatError, parseObjectives } from "./parse";

const HEADER = ["PDV", "Code POS", "Nom & Prénom", "LOGIN", "PSP V", "I-DAR", "FTTH"];

/** A workbook with one sheet. */
function workbook(rows: XlsxCell[][], sheet = "Objectifs"): Buffer {
  return writeXlsx([{ sheet, rows }]);
}

async function failure(file: Buffer): Promise<unknown> {
  return parseObjectives(file).then(
    () => null,
    (error: unknown) => error,
  );
}

describe("parseObjectives", () => {
  it("finds the header row below title rows", async () => {
    const parsed = await parseObjectives(
      workbook([
        ["Objectifs du mois"],
        [],
        ["Région Centre", null, null, null, "Mobile", "Home"],
        HEADER,
        ["NORD", "N1", "SARA ALAMI", "s.alami", 50, 5, 2],
        ["SUD", "S1", "OMAR BENNANI", "o.bennani", 40, null, 1],
      ]),
    );
    expect(parsed.sheet).toBe("Objectifs");
    expect(parsed.columns).toEqual(["PSP V", "I-DAR", "FTTH"]);
    expect(parsed.lines).toEqual([
      { row: 5, agency: "NORD", agencyCode: "N1", seller: "SARA ALAMI", login: "s.alami", supervisor: null, values: [50, 5, 2] },
      { row: 6, agency: "SUD", agencyCode: "S1", seller: "OMAR BENNANI", login: "o.bennani", supervisor: null, values: [40, null, 1] },
    ]);
    expect(parsed.warnings).toEqual([]);
  });

  it("reads the PDV, Nom & Prénom, LOGIN and Code POS columns wherever they are, whatever their case or accents", async () => {
    const parsed = await parseObjectives(
      workbook([
        ["login", "PSP", "nom & prenom", "CODE POS", "Pdv"],
        ["s.alami", 50, "  Sara   Alami ", " n 1 ", "Nord"],
        ["-", 40, "Omar Bennani", null, "Sud"],
      ]),
    );
    expect(parsed.columns).toEqual(["PSP"]);
    expect(parsed.lines).toEqual([
      { row: 2, agency: "Nord", agencyCode: "N1", seller: "Sara Alami", login: "s.alami", supervisor: null, values: [50] },
      { row: 3, agency: "Sud", agencyCode: null, seller: "Omar Bennani", login: null, supervisor: null, values: [40] },
    ]);
  });

  it("works without the optional columns", async () => {
    const parsed = await parseObjectives(workbook([["Agence", "Utilisateur", "PSP"], ["NORD", "SARA ALAMI", 50]]));
    expect(parsed.lines).toEqual([{ row: 2, agency: "NORD", agencyCode: null, seller: "SARA ALAMI", login: null, supervisor: null, values: [50] }]);
  });

  it("reads the supervisor of each line from a DSM column, which is not an objective", async () => {
    const parsed = await parseObjectives(workbook([["PDV", "DSM", "Nom & Prénom", "PSP"], ["NORD", " Karim Sup ", "SARA ALAMI", 50]]));
    expect(parsed.columns).toEqual(["PSP"]);
    expect(parsed.lines[0].supervisor).toBe("Karim Sup");
  });

  it("takes the numeric columns as objectives and skips a text column with a warning", async () => {
    const parsed = await parseObjectives(
      workbook([
        ["PDV", "DSM", "Type PDV", "Nom & Prénom", "PSP V", "Commentaire", "FTTH", "Vide"],
        ["NORD", 7, 2, "SARA ALAMI", 50, "nouvelle recrue", "2,5", null],
        ["SUD", 7, 1, "OMAR BENNANI", "1 200", null, "-", null],
      ]),
    );
    // « DSM » and « Type PDV » describe the line: they are never objectives, even when they hold numbers.
    expect(parsed.columns).toEqual(["PSP V", "FTTH"]);
    expect(parsed.lines.map((l) => l.values)).toEqual([
      [50, 2.5],
      [1200, null],
    ]);
    expect(parsed.warnings).toEqual(["Colonne(s) sans objectif chiffré ignorée(s) : « Commentaire », « Vide »."]);
  });

  it("skips total lines and blank lines", async () => {
    const parsed = await parseObjectives(
      workbook([
        HEADER,
        ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
        ["Total NORD", null, null, null, 50, 5, 2],
        [],
        ["SUD", "S1", "OMAR BENNANI", null, 40, 4, 1],
        ["SUD", null, "TOTAL", null, 40, 4, 1],
        [null, null, "Total général", null, 90, 9, 3],
      ]),
    );
    expect(parsed.lines.map((l) => [l.row, l.seller])).toEqual([
      [2, "SARA ALAMI"],
      [5, "OMAR BENNANI"],
    ]);
    expect(parsed.warnings).toEqual([]);
  });

  it("reports a line without PDV or name that holds values", async () => {
    const parsed = await parseObjectives(
      workbook([
        HEADER,
        ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
        [null, null, "OMAR BENNANI", null, 40, 4, 1],
        ["SUD", "S1", null, null, 30, null, null],
        // Nothing to lose on this one: no value at all.
        ["SUD", "S1", null, null, null, null, null],
        // A lookup that found nobody: "0" and "#N/A" stand for an empty cell.
        [0, null, "#N/A", null, 10, null, null],
      ]),
    );
    expect(parsed.lines.map((l) => l.seller)).toEqual(["SARA ALAMI"]);
    expect(parsed.warnings).toEqual(["2 ligne(s) ignorée(s) (PDV ou Nom & Prénom manquant) : ligne(s) 3, 4."]);
  });

  it("keeps the first line of a user listed twice in an agency, and both lines of a name in two agencies", async () => {
    const parsed = await parseObjectives(
      workbook([
        HEADER,
        ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
        ["SUD", "S1", "OMAR BENNANI", null, 40, 4, 1],
        ["NORD", "N1", "Sara  Alami", null, 99, 9, 9],
        // Another agency: maybe someone else of that name, and the reader cannot tell which line is the user's.
        ["SUD", "S1", "SARA ALAMI", null, 20, 2, 2],
      ]),
    );
    expect(parsed.lines.map((l) => [l.agency, l.seller, l.values[0]])).toEqual([
      ["NORD", "SARA ALAMI", 50],
      ["SUD", "OMAR BENNANI", 40],
      ["SUD", "SARA ALAMI", 20],
    ]);
    expect(parsed.warnings).toEqual(["Sara Alami figure aux lignes 2 et 4 ; la première est retenue."]);
  });

  it("judges the columns on the lines of users: a stray text or a repeated header does not drop an objective", async () => {
    const parsed = await parseObjectives(
      workbook([
        HEADER,
        ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2],
        // The header again, in the middle of the sheet.
        HEADER,
        ["SUD", "S1", "OMAR BENNANI", null, "à définir", 4, 1],
        ["SUD", "S1", "LINA CHRAIBI", null, 30, 3, 1],
        ["Total", null, null, null, "voir note", 12, 4],
      ]),
    );
    expect(parsed.columns).toEqual(HEADER.slice(4));
    expect(parsed.lines.map((l) => [l.seller, l.values[0]])).toEqual([
      ["SARA ALAMI", 50],
      ["OMAR BENNANI", null],
      ["LINA CHRAIBI", 30],
    ]);
    expect(parsed.warnings).toEqual([`Colonne « ${HEADER[4]} » : 1 valeur(s) non numérique(s) lue(s) comme vide(s).`]);
  });

  it("reads the sheet named after the objectives when several sheets have the headers", async () => {
    const parsed = await parseObjectives(
      writeXlsx([
        { sheet: "Suivi", rows: [["PDV", "Nom & Prénom", "PSP V"], ["NORD", "SARA ALAMI", 12]] },
        { sheet: "Notes", rows: [["Rappel"], ["Envoyer avant le 5"]] },
        { sheet: "OBJECTIFS OCT", rows: [HEADER, ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2]] },
      ]),
    );
    expect(parsed.sheet).toBe("OBJECTIFS OCT");
    expect(parsed.lines.map((l) => l.values)).toEqual([[50, 5, 2]]);
    expect(parsed.warnings).toEqual(["Plusieurs feuilles ont ces colonnes ; seule « OBJECTIFS OCT » est lue (ignorée(s) : « Suivi »)."]);
  });

  it("reads the first matching sheet when none is named after the objectives", async () => {
    const parsed = await parseObjectives(
      writeXlsx([
        { sheet: "Notes", rows: [["Rappel"]] },
        { sheet: "Octobre", rows: [HEADER, ["NORD", "N1", "SARA ALAMI", null, 50, 5, 2]] },
      ]),
    );
    expect(parsed.sheet).toBe("Octobre");
    expect(parsed.warnings).toEqual([]);
  });

  it("rejects a file that is not a workbook", async () => {
    const error = await failure(Buffer.from("PDV;Nom & Prénom;PSP\nNORD;SARA ALAMI;50\n"));
    expect(error).toBeInstanceOf(ObjectivesFormatError);
    expect((error as Error).message).toMatch(/^Fichier illisible/);
  });

  it("rejects a workbook without a sheet of objectives", async () => {
    const error = await failure(workbook([["Agence", "PSP"], ["NORD", 50]], "Ventes"));
    expect(error).toBeInstanceOf(ObjectivesFormatError);
    expect((error as Error).message).toMatch(/^Aucune feuille d'objectifs reconnue/);
  });

  it("rejects a sheet without any numeric column", async () => {
    const error = await failure(workbook([["PDV", "Nom & Prénom", "LOGIN", "Statut"], ["NORD", "SARA ALAMI", "s.alami", "actif"]]));
    expect(error).toBeInstanceOf(ObjectivesFormatError);
    expect((error as Error).message).toBe("La feuille « Objectifs » ne contient aucune colonne d'objectifs chiffrés.");
  });

  it("rejects a sheet whose only lines are totals", async () => {
    const error = await failure(workbook([HEADER, ["Total", null, null, null, 90, 9, 3]]));
    expect(error).toBeInstanceOf(ObjectivesFormatError);
    expect((error as Error).message).toBe("La feuille « Objectifs » ne contient aucune ligne d'objectifs.");
  });
});
