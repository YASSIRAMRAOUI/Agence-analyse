import { describe, expect, it } from "vitest";
import { buildOfferClassifier, offerKey } from "./classify";
import { compileRule, indicatorRuleSchema, type RuleSubject } from "./rules";

const PSP = 1;
const FTTH = 2;
const PLAN_49 = 10;
const PLAN_99 = 11;

const order = (patch: Partial<RuleSubject> = {}): RuleSubject => ({
  productTypeId: PSP,
  planId: PLAN_49,
  orderType: "Acquisition",
  migrationType: "-",
  ...patch,
});

describe("compileRule", () => {
  it("keeps the product families of the rule only", () => {
    const matches = compileRule({ productTypeIds: [PSP] });
    expect(matches(order())).toBe(true);
    expect(matches(order({ productTypeId: FTTH }))).toBe(false);
    expect(matches(order({ productTypeId: null }))).toBe(false);
  });

  it("includes or excludes plans", () => {
    const flexi = compileRule({ productTypeIds: [PSP], plans: { mode: "include", ids: [PLAN_49] } });
    const others = compileRule({ productTypeIds: [PSP], plans: { mode: "exclude", ids: [PLAN_49] } });
    expect([flexi(order()), others(order())]).toEqual([true, false]);
    expect([flexi(order({ planId: PLAN_99 })), others(order({ planId: PLAN_99 }))]).toEqual([false, true]);
    // An offer without plan is not one of the listed plans.
    expect([flexi(order({ planId: null })), others(order({ planId: null }))]).toEqual([false, true]);
  });

  it("ignores an empty plan list", () => {
    expect(compileRule({ productTypeIds: [PSP], plans: { mode: "include", ids: [] } })(order())).toBe(true);
  });

  it("filters on the type of order", () => {
    const acquisitions = compileRule({ productTypeIds: [PSP], orderTypes: ["acquisition"] });
    expect(acquisitions(order())).toBe(true);
    expect(acquisitions(order({ orderType: "Migration" }))).toBe(false);
    expect(acquisitions(order({ orderType: null }))).toBe(false);
  });

  it("treats a missing migration type as « - » and compares labels loosely", () => {
    const rule = compileRule({
      productTypeIds: [PSP],
      migrationTypes: { mode: "include", values: ["-", "Migration Prépayé Postpayé"] },
    });
    expect(rule(order({ migrationType: null }))).toBe(true);
    expect(rule(order({ migrationType: "" }))).toBe(true);
    expect(rule(order({ migrationType: "migration  prepaye postpaye" }))).toBe(true);
    expect(rule(order({ migrationType: "Migration Postpayé Postpayé" }))).toBe(false);
  });

  it("excludes listed migration types", () => {
    const rule = compileRule({ productTypeIds: [PSP], migrationTypes: { mode: "exclude", values: ["Migration Postpayé Postpayé"] } });
    expect(rule(order())).toBe(true);
    expect(rule(order({ migrationType: "Migration Postpayé Postpayé" }))).toBe(false);
  });
});

describe("indicatorRuleSchema", () => {
  it("requires at least one product family", () => {
    expect(indicatorRuleSchema.safeParse({ productTypeIds: [] }).success).toBe(false);
    expect(indicatorRuleSchema.safeParse({ productTypeIds: [PSP], plans: null, orderTypes: null }).success).toBe(true);
  });
});

describe("offer classification", () => {
  const classify = buildOfferClassifier([
    { key: offerKey("Forfait FLEXI 49dh RS"), productTypeId: PSP, planId: PLAN_49 },
    { key: offerKey("Offre FTTH 20 Mbps"), productTypeId: FTTH, planId: null },
  ]);

  it("matches designations without case, accents or extra spaces", () => {
    expect(classify("forfait  flexi 49DH rs")).toEqual({ productTypeId: PSP, planId: PLAN_49 });
    expect(classify("Offre FTTH 20 Mbps")).toEqual({ productTypeId: FTTH, planId: null });
  });

  it("leaves unknown or missing offers unclassified", () => {
    expect(classify("SIM Wifi Daba")).toBeNull();
    expect(classify(null)).toBeNull();
  });
});
