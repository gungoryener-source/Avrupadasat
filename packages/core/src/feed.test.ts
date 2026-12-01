import { describe, expect, it } from "vitest";
import { buildFeed, feedTsv, feedXml, validGtin, validTemplate } from "./feed";

const src = {
  sku: "HAV-01",
  name: "Havlu",
  ean: "4006381333931",
  priceCents: 1990,
  available: 3,
  titleDe: "Badetuch aus Baumwolle",
  descriptionDe: "Weich & saugfähig",
  bulletsDe: "100% Baumwolle",
  contentApproved: true,
};
const o = { brand: "Koza", linkTemplate: "https://shop.de/p/{sku}" };

describe("katalog feed'i", () => {
  it("GTIN kontrol hanesi ve adres şablonu", () => {
    expect(validGtin("4006381333931")).toBe(true);
    expect(validGtin("4006381333932")).toBe(false);
    expect(validGtin("96385074")).toBe(true);
    expect(validGtin("12345")).toBe(false);
    expect(validTemplate("https://shop.de/p/{sku}")).toBe(true);
    expect(validTemplate("http://shop.de/p/{sku}")).toBe(false);
    expect(validTemplate("https://shop.de/p/")).toBe(false);
  });

  it("eksik alanlı ürün nedenleriyle dışarıda kalır; uydurma değer yazılmaz", () => {
    const { items, skipped } = buildFeed(
      [
        src,
        { ...src, sku: "X", contentApproved: false, priceCents: null, ean: "1" },
        { ...src, sku: "Y", available: 0 },
      ],
      o,
    );
    expect(items.map((i) => i.id)).toEqual(["HAV-01", "Y"]);
    expect(items[0]).toMatchObject({
      price: "19.90 EUR",
      availability: "in_stock",
      link: "https://shop.de/p/HAV-01",
      gtin: "4006381333931",
    });
    expect(items[1]!.availability).toBe("out_of_stock");
    expect(skipped).toEqual([
      { sku: "X", missing: ["onaylı Almanca başlık", "satış fiyatı", "geçerli EAN/GTIN"] },
    ]);
  });

  it("TSV ve XML biçimi kaçışlı", () => {
    const { items } = buildFeed([{ ...src, descriptionDe: "a\tb\nc" }], o);
    const tsv = feedTsv(items).split("\n");
    expect(tsv[0]!.split("\t")[0]).toBe("id");
    expect(tsv[1]).toContain("a b c");
    const xml = feedXml(items, { title: "Koza & Co", link: "https://shop.de" });
    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
    expect(xml).toContain("<title>Koza &amp; Co</title>");
    expect(xml).toContain("<g:price>19.90 EUR</g:price>");
    expect(xml).not.toContain("<g:image_link>");
  });
});
