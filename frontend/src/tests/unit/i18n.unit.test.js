import { describe, expect, it } from "vitest";
import { EN_UI, INTERFACE_LANGUAGES, STATIC_TRANSLATIONS } from "../../i18n";

describe("frontend i18n dictionary (unit)", () => {
  it("INTERFACE_LANGUAGES contains required language metadata without duplicates", () => {
    const codes = INTERFACE_LANGUAGES.map((l) => l.code);
    expect(codes).toContain("en");
    expect(codes).toContain("hi");
    expect(codes).toContain("pa");
    expect(codes).toContain("bn");
    expect(codes).toContain("ta");
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("all static locales (en, hi, pa, bn, ta) define every EN_UI key with non-empty strings", () => {
    const expectedKeys = Object.keys(EN_UI);
    for (const locale of ["en", "hi", "pa", "bn", "ta"]) {
      const dict = STATIC_TRANSLATIONS[locale];
      expect(dict).toBeDefined();
      for (const key of expectedKeys) {
        expect(typeof dict[key], `Missing ${locale}.${key}`).toBe("string");
        expect(dict[key].trim().length, `Empty ${locale}.${key}`).toBeGreaterThan(0);
      }
    }
  });
});
