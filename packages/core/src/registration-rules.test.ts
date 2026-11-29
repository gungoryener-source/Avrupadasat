import { describe, expect, it } from "vitest";
import { ibanChecksumOk, maskIban, normalizeCompanyField } from "./registration";
import { applicableSteps, stepApplies } from "./registration-rules";

describe("koşullu kuruluş adımları", () => {
  it("Alman şirketi: kuruluş adımları var, mali temsilci yok", () => {
    const s = applicableSteps({ companyForm: "GMBH", sellsElectronics: false });
    expect(s).toEqual(expect.arrayContaining(["NOTER", "GEWERBE", "TRANSPARENZ", "BANKA"]));
    expect(s).not.toContain("FISKAL_TEMSILCI");
    expect(s).not.toContain("WEEE");
  });
  it("Türk şirketi (Almanya'da şirket yok): kuruluş adımları yok, mali temsilci var", () => {
    const s = applicableSteps({ companyForm: "NONE", sellsElectronics: true });
    expect(s).not.toContain("NOTER");
    expect(s).not.toContain("GEWERBE");
    expect(s).toContain("FISKAL_TEMSILCI");
    expect(s).toContain("WEEE");
  });
  it("tür belirlenmediyse kuruluş adımları gösterilir", () => {
    expect(stepApplies("GEWERBE", { companyForm: null, sellsElectronics: false })).toBe(true);
    expect(stepApplies("FISKAL_TEMSILCI", { companyForm: null, sellsElectronics: false })).toBe(
      false,
    );
  });
});

describe("IBAN ve WEEE", () => {
  it("IBAN kontrol hanesi doğrulanır ve maskelenir", () => {
    expect(ibanChecksumOk("DE89370400440532013000")).toBe(true);
    expect(ibanChecksumOk("DE89370400440532013001")).toBe(false);
    expect(normalizeCompanyField("iban", "de89 3704 0044 0532 0130 00")).toEqual({
      ok: true,
      value: "DE89370400440532013000",
    });
    expect(normalizeCompanyField("iban", "DE00 1234")).toMatchObject({ ok: false });
    expect(maskIban("DE89370400440532013000")).toBe("DE89 •••• •••• 3000");
  });
  it("WEEE numarası", () => {
    expect(normalizeCompanyField("weeeNumber", "de12345678")).toEqual({
      ok: true,
      value: "DE 12345678",
    });
    expect(normalizeCompanyField("weeeNumber", "DE123")).toMatchObject({ ok: false });
  });
});
