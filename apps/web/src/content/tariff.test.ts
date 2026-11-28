import { describe, expect, it } from "vitest";
import { a2mUrl, customsUnionHint, parseTariffCode, taricUrl } from "./tariff";

describe("tarife sorgusu", () => {
  it("yazım biçimlerini rakamlara indirir", () => {
    const r = parseTariffCode("6302.10.00");
    expect(r).toEqual({
      ok: true,
      digits: "63021000",
      hs6: "630210",
      taric10: "6302100000",
      chapter: 63,
    });
    expect(parseTariffCode("6302 10 00 90")).toMatchObject({ ok: true, taric10: "6302100090" });
  });
  it("geçersiz girişleri reddeder", () => {
    expect(parseTariffCode("").ok).toBe(false);
    expect(parseTariffCode("63ab").ok).toBe(false);
    expect(parseTariffCode("6302").ok).toBe(false);
    expect(parseTariffCode("63021000901").ok).toBe(false);
    expect(parseTariffCode("990000").ok).toBe(false);
  });
  it("resmî sorgu bağlantıları", () => {
    expect(a2mUrl("630210")).toBe(
      "https://trade.ec.europa.eu/access-to-markets/en/results?product=630210&origin=TR&destination=DE",
    );
    const t = new URL(taricUrl("6302100000", "TR", new Date("2026-11-28T10:00:00Z")));
    expect(t.pathname).toBe("/taxation_customs/dds2/taric/measures.jsp");
    expect(t.searchParams.get("Taric")).toBe("6302100000");
    expect(t.searchParams.get("Area")).toBe("TR");
    expect(t.searchParams.get("SimDate")).toBe("20261128");
  });
  it("Gümrük Birliği ön ipucu", () => {
    expect(customsUnionHint(63).kind).toBe("atr");
    expect(customsUnionHint(8).kind).toBe("agri");
    expect(customsUnionHint(72).kind).toBe("steel");
  });
});
