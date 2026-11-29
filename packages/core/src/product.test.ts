import { describe, expect, it } from "vitest";
import { formatCents, normalizeProduct, parseEuroToCents } from "./product";

describe("ürün kartı", () => {
  it("tutar cent'e (float yok)", () => {
    expect(parseEuroToCents("12,50")).toBe(1250);
    expect(parseEuroToCents("12.5")).toBe(1250);
    expect(parseEuroToCents("1.234,56")).toBe(123456);
    expect(parseEuroToCents("1,234.56")).toBe(123456);
    expect(parseEuroToCents("7")).toBe(700);
    expect(parseEuroToCents("0,1")).toBe(10);
    expect(parseEuroToCents("abc")).toBeNull();
    expect(parseEuroToCents("1,2,3")).toBeNull();
    expect(parseEuroToCents("12.345.678,9")).toBe(1234567890);
    expect(formatCents(123456)).toBe("1234,56");
  });
  it("alan doğrulama ve normalleştirme", () => {
    const r = normalizeProduct({
      hsCode: "6302.60.00",
      originCountry: "tr",
      netWeightG: "450",
      grossWeightG: "500",
      priceCents: "19,90",
      category: "tekstil",
      gpsrWarnings: "",
    });
    expect(r.errors).toEqual({});
    expect(r.data).toEqual({
      hsCode: "63026000",
      originCountry: "TR",
      netWeightG: 450,
      grossWeightG: 500,
      priceCents: 1990,
      category: "tekstil",
      gpsrWarnings: null,
    });
    const bad = normalizeProduct({
      hsCode: "12",
      netWeightG: "600",
      grossWeightG: "500",
      category: "x",
    });
    expect(Object.keys(bad.errors).sort()).toEqual(["category", "hsCode", "netWeightG"]);
  });
});
