import { describe, expect, it } from "vitest";
import {
  defaultDomesticShippingCents,
  defaultLandedInput,
  defaultParcelShippingCents,
  landedCost,
  LOW_VALUE,
  subscriptionMonthlyCents,
  type LandedInput,
} from "./landed-cost";
import { dropshipShippingEstimate, operations, packages } from "./pricing";

const base = (o: Partial<LandedInput> = {}): LandedInput => ({
  ...defaultLandedInput(),
  dutyPct: 12,
  palletFreightCents: 20_000,
  brokerPerShipmentCents: 8_000,
  subscription: "NONE",
  ...o,
});

describe("landedCost — paket modeli", () => {
  it("≤ €150 siparişte kalem başına €3 sabit vergi, oran kullanılmaz", () => {
    const r = landedCost(base({ unitValueCents: 5_000, unitsPerOrder: 2, itemTypesPerOrder: 2 }));
    expect(r.parcel.lowValue).toBe(true);
    const duty = r.parcel.lines.find((l) => l.label === "Gümrük vergisi")!;
    expect(duty.cents).toBe(2 * LOW_VALUE.flatDutyPerItemTypeCents);
    expect(r.parcel.complete).toBe(true);
  });

  it("€150 sınırı dahil düşük değerlidir", () => {
    expect(landedCost(base({ unitValueCents: 15_000 })).parcel.lowValue).toBe(true);
    expect(landedCost(base({ unitValueCents: 15_001 })).parcel.lowValue).toBe(false);
  });

  it("€150 üstünde oran × (ürün + kargo)", () => {
    const r = landedCost(base({ unitValueCents: 20_000, parcelShippingCents: 1_000, dutyPct: 10 }));
    const duty = r.parcel.lines.find((l) => l.label === "Gümrük vergisi")!;
    expect(duty.cents).toBe(2_100);
    expect(r.parcel.perOrderCents).toBe(1_000 + 2_100);
  });

  it("€150 üstünde oran yoksa eksik olarak işaretlenir", () => {
    const r = landedCost(base({ unitValueCents: 20_000, dutyPct: null }));
    expect(r.parcel.complete).toBe(false);
    expect(r.parcel.missing).toContain("gümrük vergisi oranı");
    expect(r.monthlyDifferenceCents).toBeNull();
  });
});

describe("landedCost — depo modeli", () => {
  it("navlun, müşavir, vergi, depolama ve gönderim sipariş başına dağıtılır", () => {
    const r = landedCost(
      base({
        unitValueCents: 2_000,
        unitsPerOrder: 1,
        ordersPerMonth: 400,
        unitsPerPallet: 200,
        palletsPerShipment: 4,
        palletFreightCents: 20_000,
        brokerPerShipmentCents: 8_000,
        dutyPct: 10,
        stockMonths: 2,
        domesticShippingCents: 500,
      }),
    );
    const get = (label: string) => r.warehouse.lines.find((l) => l.label.startsWith(label))!.cents;
    expect(get("TR → DE navlun")).toBe(100); // 20000/200
    expect(get("Gümrük müşaviri")).toBe(10); // 8000/800
    expect(get("Gümrük vergisi")).toBe(210); // (2000+100)×10%
    // 400×2/200 = 4 palet × 1300 / 400 sipariş = 13
    expect(r.warehouse.pallets).toBe(4);
    expect(get("Depolama")).toBe(Math.round((4 * operations.storagePerPalletMonth) / 400));
    expect(get("Depodan gönderim")).toBe(500);
    expect(r.warehouse.complete).toBe(true);
    expect(r.warehouse.shipmentsPerMonth).toBeCloseTo(0.5);
    // ithalat KDV'si: (2000+100+210)×800×19%
    expect(r.warehouse.importVatPerShipmentCents).toBe(Math.round(2_310 * 800 * 0.19));
  });

  it("navlun ve müşavir girilmezse eksik listelenir, toplam bilinenlerden oluşur", () => {
    const r = landedCost(base({ palletFreightCents: null, brokerPerShipmentCents: null }));
    expect(r.warehouse.complete).toBe(false);
    expect(r.warehouse.missing).toEqual(["palet navlunu", "gümrük müşaviri ücreti"]);
    expect(r.warehouse.importVatPerShipmentCents).toBeNull();
    expect(r.monthlyDifferenceCents).toBeNull();
    expect(r.warehouse.perOrderCents).toBeGreaterThan(0);
  });

  it("aylık paket ücreti fiyat listesinden; büyük hacimde üst kademe", () => {
    expect(subscriptionMonthlyCents("NONE", 5)).toBe(0);
    expect(subscriptionMonthlyCents("OPERASYON", 5)).toBe(packages.OPERASYON.monthly);
    expect(subscriptionMonthlyCents("PAZARA_GIRIS", 5)).toBe(packages.PAZARA_GIRIS.monthly);
    expect(subscriptionMonthlyCents("PAZARA_GIRIS", packages.PAZARA_GIRIS.largeFromPallets)).toBe(
      packages.PAZARA_GIRIS.monthlyLarge,
    );
    const r = landedCost(base({ subscription: "OPERASYON", ordersPerMonth: 349 }));
    expect(r.warehouse.lines.at(-1)!.cents).toBe(100);
  });

  it("sipariş yoksa sıfıra bölme olmaz", () => {
    const r = landedCost(base({ ordersPerMonth: 0, subscription: "OPERASYON" }));
    expect(r.warehouse.pallets).toBe(0);
    expect(r.monthlyDifferenceCents).toBe(0);
  });
});

describe("landedCost — karşılaştırma ve doğrulama", () => {
  it("aylık fark = (paket − depo) × sipariş", () => {
    const r = landedCost(base());
    expect(r.monthlyDifferenceCents).toBe(
      (r.parcel.perOrderCents - r.warehouse.perOrderCents) * 300,
    );
  });

  it("%0 oranda A.TR notu eklenir", () => {
    expect(landedCost(base({ dutyPct: 0 })).notes.join(" ")).toContain("A.TR");
  });

  it("geçersiz girdiler reddedilir", () => {
    expect(() => landedCost(base({ unitValueCents: -1 }))).toThrow(RangeError);
    expect(() => landedCost(base({ unitsPerPallet: 0 }))).toThrow(RangeError);
    expect(() => landedCost(base({ itemTypesPerOrder: 2, unitsPerOrder: 1 }))).toThrow(RangeError);
    expect(() => landedCost(base({ dutyPct: 120 }))).toThrow(RangeError);
    expect(() => landedCost(base({ stockMonths: 0 }))).toThrow(RangeError);
    expect(() => landedCost(base({ vatPct: 10 as 19 }))).toThrow(RangeError);
  });

  it("kargo varsayılanları fiyat listesindeki tahminlerden gelir, 2 kg üstü kg ekler", () => {
    const tr = dropshipShippingEstimate.TR;
    const mid = Math.round((tr.minCents + tr.maxCents) / 2);
    expect(defaultParcelShippingCents(1)).toBe(mid);
    expect(defaultParcelShippingCents(3.2)).toBe(mid + 2 * tr.extraPerKgCents);
    expect(defaultDomesticShippingCents(2)).toBe(
      Math.round((dropshipShippingEstimate.DE.minCents + dropshipShippingEstimate.DE.maxCents) / 2),
    );
  });
});
