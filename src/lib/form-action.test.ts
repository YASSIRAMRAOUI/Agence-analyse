import { describe, expect, it } from "vitest";
import { formValues, optionalId, optionalText, requiredId, requiredText } from "./form-action";

const value = <T>(result: { success: boolean; data?: T }) => (result.success ? result.data : "invalid");

describe("form field schemas", () => {
  it("reads optional and required references", () => {
    expect(value(optionalId.safeParse(""))).toBeNull();
    expect(value(optionalId.safeParse("42"))).toBe(42);
    for (const text of ["0", "-1", "1.5", "abc", "1e3", "99999999999"]) {
      expect(value(optionalId.safeParse(text)), text).toBe("invalid");
    }
    const required = requiredId("Choisissez une agence.");
    expect(value(required.safeParse("7"))).toBe(7);
    expect(required.safeParse("").error?.issues[0].message).toBe("Choisissez une agence.");
  });

  it("trims texts and answers in French when they are too long", () => {
    expect(value(requiredText("Le nom est obligatoire.").safeParse("  Nord "))).toBe("Nord");
    expect(requiredText("Le nom est obligatoire.").safeParse("  ").error?.issues[0].message).toBe("Le nom est obligatoire.");
    expect(requiredText("x", 5).safeParse("abcdef").error?.issues[0].message).toBe("5 caractères au maximum.");
    expect(value(optionalText().safeParse("   "))).toBeNull();
    expect(optionalText(3).safeParse("abcd").error?.issues[0].message).toBe("3 caractères au maximum.");
  });

  it("reads form data as strings", () => {
    const form = new FormData();
    form.set("name", "Nord");
    expect(formValues(form, ["name", "missing"])).toEqual({ name: "Nord", missing: "" });
  });
});

