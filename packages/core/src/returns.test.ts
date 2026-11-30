import { describe, expect, it } from "vitest";
import { normalizeOrderNo, returnRate, returnWindowOpen, rmaCode, zipMatches } from "./returns";

describe("iade kuralları", () => {
  it("posta kodu ve sipariş no karşılaştırması", () => {
    expect(zipMatches(" 10115 ", "10115")).toBe(true);
    expect(zipMatches("1011 5", "10115")).toBe(true);
    expect(zipMatches("10116", "10115")).toBe(false);
    expect(zipMatches("", "")).toBe(false);
    expect(normalizeOrderNo(" 302-123 4567 ")).toBe("302-1234567");
  });
  it("süre kargodan itibaren", () => {
    const now = new Date("2026-12-31T00:00:00Z");
    expect(returnWindowOpen(new Date("2026-12-10T00:00:00Z"), now)).toBe(true);
    expect(returnWindowOpen(new Date("2026-11-01T00:00:00Z"), now)).toBe(false);
    expect(returnWindowOpen(null, now)).toBe(false);
  });
  it("iade kodu ve oran", () => {
    let i = 0;
    expect(rmaCode(() => i++ % 32)).toMatch(/^R-[2-9A-HJ-NP-Z]{8}$/);
    expect(returnRate(3, 40)).toBe(7.5);
    expect(returnRate(1, 0)).toBeNull();
  });
});
