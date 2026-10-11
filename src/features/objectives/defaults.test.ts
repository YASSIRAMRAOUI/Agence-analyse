import { describe, expect, it } from "vitest";
import { compileRule, NON_SALE_MIGRATIONS, type RuleSubject } from "@/features/tracking/rules";
import { indicatorDefs, indicatorName, indicatorOrder } from "./defaults";

const TYPE = { psp: 1, idar: 2, box: 3, ftth: 4, adsl: 5, prepaid: 6, bir: 7 };
const PLAN = { psp49: 10, psp99: 11, idar49: 12, vacay: 13 };

const types = [
  { id: TYPE.psp, name: "PSP" },
  { id: TYPE.idar, name: "IDAR" },
  { id: TYPE.box, name: "5G" },
  { id: TYPE.ftth, name: "FTTH" },
  { id: TYPE.adsl, name: "ADSL" },
  { id: TYPE.prepaid, name: "Prépayé" },
  { id: TYPE.bir, name: "BIR" },
];
const plans = [
  { id: PLAN.psp49, productTypeId: TYPE.psp, name: "49" },
  { id: PLAN.psp99, productTypeId: TYPE.psp, name: "99" },
  // Same forfait name under another offer: not a FLEXI.
  { id: PLAN.idar49, productTypeId: TYPE.idar, name: "49" },
  { id: PLAN.vacay, productTypeId: TYPE.prepaid, name: "Vacay-wifi by inwi" },
];
const NAMES = ["PSP", "FLEXI", "Hors FLEXI", "I-DAR", "I-BOX 5G", "FTTH", "ADSL", "Migration inter-home", "VACAY", "BIR", "Bonus"];
const indicators = NAMES.map((name, i) => ({ id: i + 1, name, sortOrder: (i + 1) * 10 }));

function sale(subject: Partial<RuleSubject>): RuleSubject {
  return { productTypeId: TYPE.psp, planId: PLAN.psp49, orderType: "Acquisition", migrationType: "-", ...subject };
}

/** The counting predicate of an indicator, or null when it only carries objectives. */
function counter(name: string, withPlans: typeof plans = plans, withTypes: typeof types = types) {
  const def = indicatorDefs(indicators, withTypes, withPlans).find((d) => d.name === name)!;
  return def.rule ? compileRule(def.rule) : null;
}

describe("indicatorName", () => {
  it("follows the columns of the monthly file under their usual name", () => {
    expect(indicatorName("PSP V")).toBe("PSP");
    expect(indicatorName("psp v")).toBe("PSP");
    expect(indicatorName("PSP")).toBe("PSP");
    expect(indicatorName("I-DAR")).toBe("I-DAR");
    expect(indicatorName("IDAR")).toBe("I-DAR");
    expect(indicatorName("i dar")).toBe("I-DAR");
    expect(indicatorName("Objectif FLEXI")).toBe("FLEXI");
    expect(indicatorName("Objectif Hors FLEXI")).toBe("Hors FLEXI");
    expect(indicatorName("5G")).toBe("I-BOX 5G");
    expect(indicatorName("ADSL raccordé")).toBe("ADSL");
    expect(indicatorName("Migration")).toBe("Migration inter-home");
  });

  it("keeps a header it does not know as written", () => {
    expect(indicatorName("BIR")).toBe("BIR");
    expect(indicatorName("Bonus fidélité")).toBe("Bonus fidélité");
  });
});

describe("indicatorOrder", () => {
  it("puts the known objectives in their usual order and the others after, in file order", () => {
    const order = (name: string, position: number) => indicatorOrder(name, position);
    expect(order("PSP", 5)).toBeLessThan(order("FLEXI", 0));
    expect(order("FLEXI", 0)).toBeLessThan(order("I-DAR", 0));
    expect(order("I-DAR", 3)).toBeLessThan(order("FTTH", 1));
    expect(order("VACAY", 0)).toBeLessThan(order("BIR", 0));
    expect(order("BIR", 2)).toBeLessThan(order("Bonus", 4));
  });
});

describe("indicatorDefs", () => {
  it("keeps the stored indicators as they are", () => {
    const defs = indicatorDefs(indicators, types, plans);
    expect(defs.map((d) => [d.id, d.name, d.sortOrder])).toEqual(indicators.map((i) => [i.id, i.name, i.sortOrder]));
    expect(defs.every((d) => d.derivedFromId === null && d.derivedPercent === null)).toBe(true);
  });

  it("counts every PSP sale for PSP, whatever the forfait", () => {
    const psp = counter("PSP")!;
    expect(psp(sale({}))).toBe(true);
    expect(psp(sale({ planId: PLAN.psp99 }))).toBe(true);
    expect(psp(sale({ planId: null, migrationType: null }))).toBe(true);
    expect(psp(sale({ orderType: "Migration", migrationType: "Migration Prépayé Postpayé" }))).toBe(true);
    expect(psp(sale({ productTypeId: TYPE.idar, planId: PLAN.idar49 }))).toBe(false);
    expect(psp(sale({ productTypeId: null, planId: null }))).toBe(false);
  });

  it("leaves the migrations that are not sales out of PSP", () => {
    const psp = counter("PSP")!;
    for (const migrationType of NON_SALE_MIGRATIONS) {
      expect(psp(sale({ orderType: "Migration", migrationType }))).toBe(false);
    }
    expect(psp(sale({ migrationType: "  migration postpaye   POSTPAYE " }))).toBe(false);
  });

  it("counts PSP at forfait 49 for FLEXI", () => {
    const flexi = counter("FLEXI")!;
    expect(flexi(sale({}))).toBe(true);
    expect(flexi(sale({ planId: PLAN.psp99 }))).toBe(false);
    expect(flexi(sale({ planId: null }))).toBe(false);
    expect(flexi(sale({ productTypeId: TYPE.idar, planId: PLAN.idar49 }))).toBe(false);
    expect(flexi(sale({ migrationType: NON_SALE_MIGRATIONS[0] }))).toBe(false);
  });

  it("gives FLEXI no rule when forfait 49 does not exist", () => {
    const without = plans.filter((p) => p.id !== PLAN.psp49);
    expect(counter("FLEXI", without)).toBeNull();
    // The forfait 49 of another offer does not make one either.
    expect(without.some((p) => p.name === "49")).toBe(true);
  });

  it("counts PSP outside forfait 49 for Hors FLEXI", () => {
    const hors = counter("Hors FLEXI")!;
    expect(hors(sale({}))).toBe(false);
    expect(hors(sale({ planId: PLAN.psp99 }))).toBe(true);
    expect(hors(sale({ planId: null }))).toBe(true);
    expect(hors(sale({ planId: PLAN.psp99, migrationType: NON_SALE_MIGRATIONS[1] }))).toBe(false);
    expect(hors(sale({ productTypeId: TYPE.idar, planId: PLAN.idar49 }))).toBe(false);
    // Without a forfait 49 (renamed, say) the FLEXI sales could not be left out: nothing is counted rather than everything.
    expect(counter("Hors FLEXI", plans.filter((p) => p.id !== PLAN.psp49))).toBeNull();
  });

  it("still counts when the offer is named like its objective or like the header of the file", () => {
    const renamed = (name: string) => types.map((t) => (t.id === TYPE.box ? { ...t, name } : t));
    for (const name of ["I-BOX 5G", "ibox 5g", "5G"]) {
      const box = counter("I-BOX 5G", plans, renamed(name))!;
      expect(box(sale({ productTypeId: TYPE.box, planId: null })), name).toBe(true);
      expect(box(sale({})), name).toBe(false);
    }
    expect(counter("I-BOX 5G", plans, renamed("Box"))).toBeNull();
  });

  it("finds the offer of each known objective by its name", () => {
    expect(counter("I-DAR")!(sale({ productTypeId: TYPE.idar, planId: null }))).toBe(true);
    expect(counter("I-BOX 5G")!(sale({ productTypeId: TYPE.box, planId: null }))).toBe(true);
    expect(counter("FTTH")!(sale({ productTypeId: TYPE.ftth, planId: null }))).toBe(true);
    expect(counter("ADSL")!(sale({ productTypeId: TYPE.adsl, planId: null }))).toBe(true);
    expect(counter("FTTH")!(sale({ productTypeId: TYPE.adsl, planId: null }))).toBe(false);
    expect(counter("VACAY")!(sale({ productTypeId: TYPE.prepaid, planId: PLAN.vacay }))).toBe(true);
    expect(counter("VACAY")!(sale({ productTypeId: TYPE.prepaid, planId: null }))).toBe(false);
  });

  it("counts only the migrations between home offers for Migration inter-home", () => {
    const migration = counter("Migration inter-home")!;
    expect(migration(sale({ productTypeId: TYPE.ftth, planId: null, migrationType: "Migration ADSL Vers FTTH" }))).toBe(true);
    expect(migration(sale({ productTypeId: TYPE.adsl, planId: null, migrationType: "Migration Idar vers ADSL" }))).toBe(true);
    expect(migration(sale({ productTypeId: TYPE.ftth, planId: null }))).toBe(false);
    expect(migration(sale({ productTypeId: TYPE.idar, planId: null, migrationType: "Migration Idar vers FTTH" }))).toBe(false);
  });

  it("counts the offer named like a column the app does not know", () => {
    const def = indicatorDefs(indicators, types, plans).find((d) => d.name === "BIR")!;
    expect(def.rule?.productTypeIds).toEqual([TYPE.bir]);
    expect(def.rule?.plans).toBeUndefined();
    const bir = compileRule(def.rule!);
    expect(bir(sale({ productTypeId: TYPE.bir, planId: null }))).toBe(true);
    expect(bir(sale({ productTypeId: TYPE.bir, planId: null, migrationType: NON_SALE_MIGRATIONS[0] }))).toBe(false);
    expect(bir(sale({}))).toBe(false);
  });

  it("gives no rule to a column that names no offer", () => {
    expect(counter("Bonus")).toBeNull();
    // A known objective whose offer is not in the Forfaits tab yet only carries objectives.
    expect(counter("FTTH", plans, types.filter((t) => t.id !== TYPE.ftth))).toBeNull();
  });

  it("flags the members of the HOME total", () => {
    const defs = indicatorDefs(indicators, types, plans);
    expect(defs.filter((d) => d.inHome).map((d) => d.name)).toEqual(["I-DAR", "I-BOX 5G", "FTTH", "ADSL"]);
  });

  it("shows the main objectives first, and an unknown column when it counts something", () => {
    const defs = indicatorDefs(indicators, types, plans);
    // "BIR" is the name of an offer; "Bonus" names none and only carries objectives.
    expect(defs.filter((d) => d.isMain).map((d) => d.name)).toEqual(["PSP", "I-DAR", "I-BOX 5G", "FTTH", "ADSL", "BIR"]);
    // A known main objective stays one when its offer is missing: the dashboard shows it as not counted.
    const withoutFibre = indicatorDefs(indicators, types.filter((t) => t.id !== TYPE.ftth), plans);
    expect(withoutFibre.find((d) => d.name === "FTTH")).toMatchObject({ isMain: true, rule: null });
  });
});
