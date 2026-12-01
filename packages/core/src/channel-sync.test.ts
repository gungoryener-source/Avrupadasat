import { describe, expect, it } from "vitest";
import { backoffMs, listingProblems, sellableQty } from "./channel-sync";

describe("kanal senkron kuralları", () => {
  it("satılabilir stok: rezerve, SKT'si geçmiş ve tampon düşülür, negatif olmaz", () => {
    expect(sellableQty({ quantity: 20, reserved: 3, expiredQty: 5, buffer: 2 })).toBe(10);
    expect(sellableQty({ quantity: 2, reserved: 1, expiredQty: 0, buffer: 5 })).toBe(0);
    expect(sellableQty({ quantity: 5, reserved: 0, expiredQty: 0, buffer: -3 })).toBe(5);
  });

  it("üstel bekleme 15 dk'dan başlar, 24 saati aşmaz", () => {
    expect(backoffMs(1)).toBe(15 * 60_000);
    expect(backoffMs(2)).toBe(30 * 60_000);
    expect(backoffMs(4)).toBe(120 * 60_000);
    expect(backoffMs(20)).toBe(24 * 3_600_000);
  });

  it("listeleme hazırlığı: GPSR, EAN, fiyat, içerik", () => {
    expect(
      listingProblems({
        ean: null,
        priceCents: 0,
        gpsrManufacturer: " ",
        gpsrResponsible: null,
        contentApproved: false,
      }),
    ).toEqual([
      "Almanca içerik onayı",
      "EAN",
      "satış fiyatı",
      "GPSR üretici bilgisi",
      "GPSR AB sorumlu kişi",
    ]);
    expect(
      listingProblems({
        ean: "4006381333931",
        priceCents: 100,
        gpsrManufacturer: "Koza A.Ş., Bursa",
        gpsrResponsible: "Koza GmbH, Berlin",
        contentApproved: true,
      }),
    ).toEqual([]);
  });
});
