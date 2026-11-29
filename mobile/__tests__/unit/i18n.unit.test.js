import { EN_UI, INTERFACE_LANGUAGES, STATIC_TRANSLATIONS } from "../../src/i18n";

describe("mobile i18n dictionary (unit)", () => {
  it("exposes valid unique INTERFACE_LANGUAGES codes", () => {
    const codes = INTERFACE_LANGUAGES.map((l) => l.code);
    expect(codes.slice(0, 5)).toEqual(["en", "hi", "pa", "bn", "ta"]);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("includes every EN_UI key with non-empty values across en, hi, pa, bn, ta", () => {
    const keys = Object.keys(EN_UI);
    for (const locale of ["en", "hi", "pa", "bn", "ta"]) {
      const dict = STATIC_TRANSLATIONS[locale];
      expect(dict).toBeDefined();
      for (const k of keys) {
        expect(typeof dict[k]).toBe("string");
        expect(dict[k].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
