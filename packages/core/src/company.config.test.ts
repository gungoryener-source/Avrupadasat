import { afterEach, describe, expect, it, vi } from "vitest";
import {
  company,
  companyProblems,
  hasRegister,
  invoiceSellerProblems,
  isSoleTrader,
  representation,
} from "./company.config";

const sole = {
  COMPANY_LEGAL_FORM: "Einzelunternehmen",
  COMPANY_NAME: "Max Mustermann",
  COMPANY_TRADE_NAME: "Musterhandel",
  COMPANY_STREET: "Musterweg 1",
  COMPANY_ZIP: "12345",
  COMPANY_CITY: "Musterstadt",
  COMPANY_PHONE: "+49 30 1234567",
  COMPANY_VAT_ID: "DE123456789",
  COMPANY_EORI: "DE1234567890123",
};

function stub(env: Record<string, string>) {
  for (const k of Object.keys(process.env)) if (k.startsWith("COMPANY_")) vi.stubEnv(k, "");
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
}

afterEach(() => vi.unstubAllEnvs());

describe("şirket bilgileri: şahıs işletmesi", () => {
  it("sahibin adı her zaman görünür, işletme adı eklenir", () => {
    stub(sole);
    const c = company();
    expect(c.legalForm).toBe("einzelunternehmen");
    expect(c.legalName).toBe("Max Mustermann");
    expect(c.name).toBe("Max Mustermann – Musterhandel");
    expect(c.eori).toBe("DE1234567890123");
    expect(isSoleTrader(c)).toBe(true);
    expect(hasRegister(c)).toBe(false);
  });

  it("temsil satırı 'Inhaber', 'Geschäftsführer' kullanılmaz", () => {
    stub(sole);
    expect(representation()).toEqual({ label: "Inhaber", value: "Max Mustermann" });
  });

  it("sicil ve Geschäftsführer eksik sayılmaz", () => {
    stub(sole);
    expect(companyProblems()).toEqual([]);
  });

  it("USt-IdNr. ve EORI biçimi denetlenir", () => {
    stub({ ...sole, COMPANY_VAT_ID: "DE12", COMPANY_EORI: "TR123" });
    const p = companyProblems();
    expect(p).toContain("COMPANY_VAT_ID biçimi (DE + 9 rakam)");
    expect(p).toContain("COMPANY_EORI biçimi (DE + en çok 15 rakam)");
  });

  it("fatura için IBAN yoksa uyarır", () => {
    stub(sole);
    expect(invoiceSellerProblems()).toEqual(["COMPANY_IBAN"]);
  });
});

describe("şirket bilgileri: sermaye şirketi (geriye uyum)", () => {
  it("biçim boşsa sicil ve Geschäftsführer istenir", () => {
    stub({ ...sole, COMPANY_LEGAL_FORM: "", COMPANY_NAME: "Muster GmbH" });
    const c = company();
    expect(c.name).toBe("Muster GmbH");
    expect(hasRegister(c)).toBe(true);
    expect(companyProblems()).toEqual(
      expect.arrayContaining([
        "COMPANY_MANAGING_DIRECTORS",
        "COMPANY_REGISTER_COURT",
        "COMPANY_REGISTER_NUMBER",
      ]),
    );
    expect(representation().label).toBe("Vertreten durch");
  });

  it("e.K.: sicil istenir, temsil 'Inhaber'", () => {
    stub({ ...sole, COMPANY_LEGAL_FORM: "e.K." });
    expect(companyProblems()).toEqual(["COMPANY_REGISTER_COURT", "COMPANY_REGISTER_NUMBER"]);
    expect(representation().label).toBe("Inhaber");
  });
});
