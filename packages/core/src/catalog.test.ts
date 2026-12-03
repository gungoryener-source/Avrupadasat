import { describe, expect, it } from "vitest";
import {
  CATALOG_CSV_COLUMNS,
  grossOf,
  netOf,
  parseCatalogCsv,
  parseEuro,
  productInput,
  publishProblems,
  vendorApplication,
} from "./catalog";

const base = {
  title: "Pamuklu havlu",
  descriptionTr: "Yüzde yüz pamuk, 600 gsm banyo havlusu.",
  category: "tekstil",
  gpsrManufacturer: "Örnek Tekstil A.Ş., Denizli",
  shipFromTr: true,
  shipFromDe: false,
  handlingDays: 2,
  variants: [
    { vendorSku: "H-1", wholesaleCents: 650, rrpCents: 1990, stock: 10, weightGrams: 600 },
  ],
};

describe("katalog fiyatları", () => {
  it("euro metnini cent'e çevirir", () => {
    expect(parseEuro("12,90")).toBe(1290);
    expect(parseEuro("12.90")).toBe(1290);
    expect(parseEuro("1.299,00")).toBe(129900);
    expect(parseEuro("€ 5")).toBe(500);
    expect(parseEuro("abc")).toBeNull();
    expect(parseEuro("")).toBeNull();
  });
  it("KDV dahil/hariç dönüşümü %19 ile", () => {
    expect(netOf(1190)).toBe(1000);
    expect(grossOf(1000)).toBe(1190);
  });
});

describe("ürün doğrulaması", () => {
  it("geçerli ürün", () => {
    expect(productInput.safeParse(base).success).toBe(true);
  });
  it("en az bir gönderim yeri", () => {
    const r = productInput.safeParse({ ...base, shipFromTr: false });
    expect(r.success).toBe(false);
  });
  it("toptan fiyat perakendenin net tutarından düşük olmalı (satıcı marjı)", () => {
    const r = productInput.safeParse({
      ...base,
      variants: [{ ...base.variants[0], wholesaleCents: 1700 }],
    });
    expect(r.success).toBe(false);
  });
  it("tekrarlayan SKU reddedilir (büyük/küçük harf duyarsız)", () => {
    const r = productInput.safeParse({
      ...base,
      variants: [base.variants[0], { ...base.variants[0], vendorSku: "h-1" }],
    });
    expect(r.success).toBe(false);
  });
});

describe("CSV toplu yükleme", () => {
  const head = CATALOG_CSV_COLUMNS as unknown as string[];
  const row = (o: Record<string, string>) => head.map((c) => o[c] ?? "");
  const p1 = {
    urun_kodu: "A",
    baslik: "Pamuklu havlu",
    kategori: "tekstil",
    aciklama: "Yüzde yüz pamuk, 600 gsm banyo havlusu.",
    uretici_gpsr: "Örnek Tekstil A.Ş., Denizli",
    turkiyeden_gonderim: "evet",
    sku: "A-1",
    toptan_fiyat_eur: "6,50",
    satis_fiyati_eur: "19,90",
    stok: "5",
    agirlik_gr: "600",
  };
  it("aynı ürün kodu varyantları gruplar", () => {
    const { products, errors } = parseCatalogCsv([
      head,
      row(p1),
      row({
        urun_kodu: "A",
        sku: "A-2",
        toptan_fiyat_eur: "6,50",
        satis_fiyati_eur: "19,90",
        stok: "3",
        agirlik_gr: "600",
      }),
    ]);
    expect(errors).toEqual([]);
    expect(products).toHaveLength(1);
    expect(products[0]!.input.variants.map((v) => v.vendorSku)).toEqual(["A-1", "A-2"]);
    expect(products[0]!.input.variants[0]!.wholesaleCents).toBe(650);
  });
  it("hatalı ürün satır numarasıyla raporlanır, diğerleri yüklenir", () => {
    const { products, errors } = parseCatalogCsv([
      head,
      row(p1),
      row({ ...p1, urun_kodu: "B", sku: "B-1", kategori: "silah" }),
    ]);
    expect(products).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.row).toBe(3);
  });
  it("eksik zorunlu sütun", () => {
    const { errors } = parseCatalogCsv([
      ["urun_kodu", "baslik"],
      ["A", "x"],
    ]);
    expect(errors[0]!.message).toMatch(/Eksik sütun/);
  });
});

describe("başvuru ve yayın eksikleri", () => {
  it("KVKK ve şart onayı zorunlu", () => {
    const r = vendorApplication.safeParse({
      name: "Örnek",
      legalName: "Örnek A.Ş.",
      contactName: "Ali Veli",
      email: "ali@ornek.de",
      phone: "+90 555 000 0000",
      city: "Bursa",
      consentKvkk: true,
      consentTerms: false,
    });
    expect(r.success).toBe(false);
  });
  it("görselsiz ürün yayın eksiği verir", () => {
    expect(
      publishProblems({
        images: [],
        variants: [{ ean: null }],
        hsCode: null,
        gpsrResponsible: null,
      }),
    ).toHaveLength(4);
  });
});

describe("satıcı fiyat kuralı", () => {
  it(",99 yuvarlama", async () => {
    const { roundTo99 } = await import("./catalog");
    expect(roundTo99(1990)).toBe(1999);
    expect(roundTo99(1999)).toBe(1999);
    expect(roundTo99(2000)).toBe(2099);
    expect(roundTo99(1950)).toBe(1999);
  });
  it("toptan + %60 → KDV dahil ,99", async () => {
    const { sellPriceCents } = await import("./catalog");
    // 10,00 × 1,6 = 16,00 net → 19,04 brüt → 19,99
    expect(sellPriceCents(1000, { markupPct: 60, markupFixedCents: 0, round99: true })).toBe(1999);
    expect(sellPriceCents(1000, { markupPct: 0, markupFixedCents: 500, round99: false })).toBe(
      1785,
    );
  });
  it("birim kâr", async () => {
    const { unitProfit } = await import("./catalog");
    const r = unitProfit({
      sellGrossCents: 1190,
      wholesaleCents: 500,
      feePct: 15,
      shippingCents: 200,
    });
    expect(r).toMatchObject({ netCents: 1000, feeCents: 179, profitCents: 121 });
  });
});

describe("gönderim yolu ve tahmin (D3)", () => {
  it("tüm satırlar DE stoğundan karşılanırsa DE", async () => {
    const { chooseRoute } = await import("./catalog");
    const l = { quantity: 2, shipFromTr: true, shipFromDe: true, stock: 10, stockDe: 5 };
    expect(chooseRoute([l])).toBe("DE");
    expect(chooseRoute([l, { ...l, stockDe: 1 }])).toBe("TR");
    expect(chooseRoute([{ ...l, shipFromDe: false }])).toBe("TR");
  });
  it("süre ve maliyet tahmini; ağır pakete kg başı ek", async () => {
    const { deliveryEstimate } = await import("./catalog");
    const { dropshipShippingEstimate } = await import("./pricing");
    expect(deliveryEstimate("DE", 3, 500, dropshipShippingEstimate)).toMatchObject({
      minDays: 2,
      maxDays: 4,
    });
    const tr = deliveryEstimate("TR", 2, 3500, dropshipShippingEstimate);
    expect(tr.minDays).toBe(6);
    expect(tr.minCents).toBe(800 + 2 * 300);
  });
});
