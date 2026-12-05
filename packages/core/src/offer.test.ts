import { describe, expect, it } from "vitest";
import { marketplaceFit, offerInput, scenarioCosts, timeline } from "./offer";
import { buildQuoteLines, estimateMonthly, packages, vatRegistrationService } from "./pricing";

const cost = {
  pallets: 5,
  ordersPerMonth: 200,
  skus: 20,
  marketplace: true,
  customerService: false,
  accounting: false,
};
const base = offerInput.parse({ recommended: "UG" });

describe("senaryo maliyetleri", () => {
  it("aylık bedel üç senaryoda aynı; fark kuruluşta", () => {
    const s = scenarioCosts(base, cost, undefined);
    const monthly = estimateMonthly(cost).total;
    expect(s.map((x) => x.code)).toEqual(["VAT_ONLY", "UG", "GMBH"]);
    for (const x of s) expect(x.monthlyCents).toBe(monthly);
    const ug = s.find((x) => x.code === "UG")!;
    expect(ug.serviceCents).toBe(Math.round(packages.BASLANGIC.oneTime.UG * 0.7));
    expect(ug.firstYear.minCents).toBe(ug.serviceCents! + monthly * 12 + ug.thirdParty.minCents);
    expect(ug.firstYear.maxCents).toBeGreaterThan(ug.firstYear.minCents);
  });

  it("fiyatı belirlenmemiş kalemler toplama katılmaz, eksik olarak listelenir", () => {
    const s = scenarioCosts(base, cost, null);
    const vat = s.find((x) => x.code === "VAT_ONLY")!;
    if (vatRegistrationService.oneTimeCents === null) {
      expect(vat.serviceCents).toBeNull();
      expect(vat.missing.join()).toContain("Vergi kaydı");
    }
    expect(vat.missing.join()).toContain("Taşıma");
    expect(vat.missing.join()).toContain("Gümrük vergisi");
    expect(vat.thirdParty).toEqual({ minCents: 0, maxCents: 0 });
  });

  it("ekip nakliye ve müşavir fiyatı girerse yıllık lojistik hesaplanır", () => {
    const o = {
      ...base,
      shipmentsPerYear: 4,
      palletsPerShipment: 5,
      freightPerPalletCents: 10_000,
      brokerPerShipmentCents: 15_000,
    };
    const s = scenarioCosts(o, cost, 20_000);
    expect(s[0]!.logisticsYearCents).toBe(4 * (5 * 10_000 + 15_000) + 4 * 20_000);
    expect(s[0]!.missing.some((m) => m.startsWith("Taşıma"))).toBe(false);
  });
});

describe("pazaryeri uygunluğu", () => {
  it("kayıt gereksinimleri kontrol listesinden; birim kâr yalnız fiyat girilince", () => {
    const none = marketplaceFit(base, ["lucid", "weee", "vat"], 200);
    expect(none[0]!.requirements).toEqual([
      "LUCID ambalaj kayıt numarası",
      "WEEE (stiftung ear) kayıt numarası",
    ]);
    expect(none[0]!.unit).toBeNull();
    const withPrice = marketplaceFit(
      { ...base, sellGrossCents: 2_999, unitCostCents: 800, shipToBuyerCents: 450 },
      [],
      200,
    );
    const amz = withPrice.find((m) => m.code === "AMAZON")!;
    // 29,99 € brüt → net 25,20; komisyon %15 = 4,50; maliyet 8,00 + depo 2,10; kargo 4,50
    expect(amz.unit).toMatchObject({ netCents: 2_520, feeCents: 450, fulfillmentCents: 210 });
    expect(amz.unit!.profitCents).toBe(2_520 - 450 - 800 - 210 - 450);
    expect(withPrice.find((m) => m.code === "WEBSHOP")!.unit!.profitCents).toBeGreaterThan(
      amz.unit!.profitCents,
    );
  });
});

describe("zaman çizelgesi ve teklif kalemi", () => {
  it("vergi numarası senaryosunda noter adımı yok", () => {
    expect(timeline("VAT_ONLY", true).some((t) => t.title.includes("Noter"))).toBe(false);
    expect(timeline("GMBH", true).some((t) => t.title.includes("Noter"))).toBe(true);
  });
  it("vergi kaydı kalemi: şirketle birlikte seçilemez; fiyat yoksa teklif oluşmaz", () => {
    expect(() => buildQuoteLines("PAZARA_GIRIS", "UG", 5, { vatRegistration: true })).toThrow();
    if (vatRegistrationService.oneTimeCents === null)
      expect(() => buildQuoteLines("PAZARA_GIRIS", "NONE", 5, { vatRegistration: true })).toThrow(
        /tanımlı değil/,
      );
  });
});
