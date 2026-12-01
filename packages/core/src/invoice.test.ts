import { describe, expect, it } from "vitest";
import {
  creditNoteAmounts,
  effectiveVatRate,
  facturXml,
  nextNumber,
  numberPrefix,
  previousPeriod,
  servicePeriod,
  totalsFor,
  vatModeProblem,
} from "./invoice";

const lines = [
  {
    code: "SUB",
    description: "Paket <aylık> & depo",
    quantity: 1,
    unitCents: 49900,
    totalCents: 49900,
  },
];

describe("fatura kuralları", () => {
  it("KDV türü ve oran; ters yüklemede USt-IdNr zorunlu", () => {
    expect(effectiveVatRate("DOMESTIC", 19)).toBe(19);
    expect(effectiveVatRate("EU_REVERSE_CHARGE", 19)).toBe(0);
    expect(effectiveVatRate("NON_EU_NOT_TAXABLE", 19)).toBe(0);
    expect(vatModeProblem("EU_REVERSE_CHARGE", null)).toMatch(/zorunlu/);
    expect(vatModeProblem("EU_REVERSE_CHARGE", "DE123456789")).toMatch(/Alman/);
    expect(vatModeProblem("EU_REVERSE_CHARGE", "ATU12345678")).toBeNull();
    expect(vatModeProblem("NON_EU_NOT_TAXABLE", null)).toBeNull();
  });
  it("numara serileri, dönem, iptal tutarları", () => {
    expect(numberPrefix("CREDIT_NOTE", 2026)).toBe("AS-G-2026-");
    expect(nextNumber("AS-R-2026-", "AS-R-2026-00041")).toBe("AS-R-2026-00042");
    expect(nextNumber("AS-R-2027-", null)).toBe("AS-R-2027-00001");
    expect(servicePeriod("2026-02").to.toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(previousPeriod(new Date("2027-01-01T05:00:00Z"))).toBe("2026-12");
    const t = totalsFor(lines, 19);
    expect(t).toMatchObject({ netCents: 49900, vatCents: 9481, grossCents: 59381 });
    expect(creditNoteAmounts(t)).toMatchObject({ netCents: -49900, grossCents: -59381 });
  });
  it("e-fatura XML: tür kodu, vergi kategorisi, kaçış karakterleri, iptalde referans", () => {
    const base = {
      number: "AS-R-2026-00001",
      issuedAt: new Date("2026-12-01T00:00:00Z"),
      dueAt: new Date("2026-12-15T00:00:00Z"),
      period: "2026-11",
      seller: {
        name: "Muster GmbH",
        street: "Weg 1",
        zip: "10115",
        city: "Berlin",
        country: "DE",
        vatId: "DE999999999",
        iban: "DE89 3704 0044 0532 0130 00",
      },
      buyer: {
        name: "Yıldız Tekstil A.Ş.",
        street: "Cad. 5",
        zip: "34000",
        city: "İstanbul",
        country: "TR",
      },
      vatRatePct: 0,
      amounts: totalsFor(lines, 0),
    };
    const x = facturXml({ ...base, kind: "INVOICE", vatMode: "NON_EU_NOT_TAXABLE" });
    expect(x).toContain("<ram:TypeCode>380</ram:TypeCode>");
    expect(x).toContain("<ram:CategoryCode>O</ram:CategoryCode>");
    expect(x).toContain("Paket &lt;aylık&gt; &amp; depo");
    expect(x).toContain("<ram:IBANID>DE89370400440532013000</ram:IBANID>");
    expect(x).toContain('<udt:DateTimeString format="102">20261130</udt:DateTimeString>');
    const c = facturXml({
      ...base,
      kind: "CREDIT_NOTE",
      number: "AS-G-2026-00001",
      vatMode: "EU_REVERSE_CHARGE",
      amounts: creditNoteAmounts(base.amounts),
      precedingNumber: "AS-R-2026-00001",
    });
    expect(c).toContain("<ram:TypeCode>381</ram:TypeCode>");
    expect(c).toContain("<ram:CategoryCode>AE</ram:CategoryCode>");
    expect(c).toContain("<ram:IssuerAssignedID>AS-R-2026-00001</ram:IssuerAssignedID>");
    expect(c).toContain("<ram:GrandTotalAmount>-499.00</ram:GrandTotalAmount>");
  });
});
