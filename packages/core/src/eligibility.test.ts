import { describe, expect, it } from "vitest";
import { estimateCustoms, reportContent, suggestChannels, viewReport } from "./eligibility";

describe("uygunluk raporu hesapları", () => {
  it("gümrük kıymeti, vergi ve ithalat KDV'si", () => {
    expect(
      estimateCustoms({
        goodsValueCents: 1_000_000,
        freightCents: 50_000,
        dutyRatePct: 4,
        reducedVat: false,
      }),
    ).toEqual({
      customsValueCents: 1_050_000,
      dutyCents: 42_000,
      importVatCents: 207_480, // (10.500 + 420) × %19
      importVatPct: 19,
    });
    expect(
      estimateCustoms({
        goodsValueCents: 100_000,
        freightCents: 0,
        dutyRatePct: 0,
        reducedVat: true,
      }).importVatCents,
    ).toBe(7_000);
  });

  it("oran bilinmiyorsa vergi ve KDV hesaplanmaz (uydurma sayı yok)", () => {
    const e = estimateCustoms({
      goodsValueCents: 100_000,
      freightCents: 0,
      dutyRatePct: null,
      reducedVat: false,
    });
    expect(e.dutyCents).toBeNull();
    expect(e.importVatCents).toBeNull();
  });

  it("kanal önerisi: hedef kanallar önce, B2C'de pazaryeri, B2B'de toptan", () => {
    const base = {
      category: "tekstil",
      electric: false,
      battery: false,
      foodContact: false,
      stockInGermany: true,
    } as const;
    expect(suggestChannels({ ...base, buyers: "B2C" }, ["ebay"]).map((c) => c.code)).toEqual([
      "ebay",
      "amazon",
      "webshop",
    ]);
    expect(suggestChannels({ ...base, buyers: "B2B" }).map((c) => c.code)).toEqual(["b2b"]);
    expect(suggestChannels({ ...base, buyers: "both" }, ["unsure"]).map((c) => c.code)).toEqual([
      "amazon",
      "webshop",
      "b2b",
    ]);
  });

  it("görünüm: paket önerisi ve aylık maliyet tek kaynaktan", () => {
    const content = reportContent.parse({
      answers: {
        category: "gida",
        electric: false,
        battery: false,
        foodContact: false,
        buyers: "B2C",
        stockInGermany: true,
      },
      checklist: [],
      customs: { goodsValueCents: 0, freightCents: 0, dutyRatePct: null },
      companyModel: "UG",
      companyReason: "",
      channels: [],
      cost: {
        pallets: 5,
        ordersPerMonth: 200,
        skus: 10,
        marketplace: true,
        customerService: false,
        accounting: false,
      },
      summary: "",
    });
    const v = viewReport(content);
    expect(v.packageCode).toBe("PAZARA_GIRIS");
    expect(v.monthly.total).toBeGreaterThan(v.monthly.subscription);
    expect(v.content.customs.reducedVat).toBe(false);
  });
});
