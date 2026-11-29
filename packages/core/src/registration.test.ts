import { describe, expect, it } from "vitest";
import { missingStepValues, normalizeCompanyField, STEP_FIELDS } from "./registration";

describe("kayıt adımı değerleri", () => {
  it("biçimler normalleştirilir", () => {
    expect(normalizeCompanyField("vatId", " de 123 456 789 ")).toEqual({
      ok: true,
      value: "DE123456789",
    });
    expect(normalizeCompanyField("registerNumber", "hrb123456b")).toEqual({
      ok: true,
      value: "HRB 123456 B",
    });
    expect(normalizeCompanyField("taxNumber", "12/345/67890")).toEqual({
      ok: true,
      value: "12/345/67890",
    });
    expect(normalizeCompanyField("eoriNumber", "de1234567890123")).toEqual({
      ok: true,
      value: "DE1234567890123",
    });
  });

  it("hatalı ve boş değerler reddedilir", () => {
    expect(normalizeCompanyField("vatId", "DE12345")).toMatchObject({ ok: false });
    expect(normalizeCompanyField("lucidNumber", "DE12")).toMatchObject({ ok: false });
    expect(normalizeCompanyField("taxNumber", "12/34")).toMatchObject({ ok: false });
    expect(normalizeCompanyField("registeredAt", "2026-13-40")).toMatchObject({ ok: false });
    expect(normalizeCompanyField("registerCourt", "")).toMatchObject({ ok: false });
  });

  it("adım → zorunlu alanlar; eksikler bulunur", () => {
    expect(STEP_FIELDS.TICARET_SICILI).toEqual(["registerNumber", "registerCourt", "registeredAt"]);
    expect(missingStepValues("UST_ID", {})).toEqual(["vatId"]);
    expect(missingStepValues("UST_ID", { vatId: "DE123456789" })).toEqual([]);
    expect(missingStepValues("VEKALETNAME", {})).toEqual([]);
  });
});
