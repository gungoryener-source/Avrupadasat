import { describe, expect, it } from "vitest";
import {
  expiryStatus,
  fefoAllocate,
  formatExpiry,
  lotRequired,
  normalizeLotNo,
  parseExpiry,
} from "./lots";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("parti ve SKT", () => {
  it("SKT biçimleri; geçersiz tarih reddedilir", () => {
    expect(parseExpiry("31.12.2027")).toEqual(d("2027-12-31"));
    expect(parseExpiry("2027-02-28")).toEqual(d("2027-02-28"));
    expect(parseExpiry("02/2028")).toEqual(d("2028-02-29"));
    expect(parseExpiry("")).toBeNull();
    expect(parseExpiry("31.02.2027")).toBeUndefined();
    expect(parseExpiry("2027/12/31")).toBeUndefined();
    expect(formatExpiry(d("2027-05-01"))).toBe("01.05.2027");
  });
  it("parti no normalize edilir; kategori kuralı", () => {
    expect(normalizeLotNo(" l-12 ")).toBe("L-12");
    expect(normalizeLotNo("")).toBeNull();
    expect(normalizeLotNo("<x>")).toBeUndefined();
    expect(lotRequired("gida")).toBe(true);
    expect(lotRequired("tekstil")).toBe(false);
    expect(lotRequired(null)).toBe(false);
  });
  it("SKT durumu gün hassasiyetinde", () => {
    const now = new Date("2027-01-10T15:00:00Z");
    expect(expiryStatus(d("2027-01-09"), now)).toBe("expired");
    expect(expiryStatus(d("2027-01-10"), now)).toBe("soon");
    expect(expiryStatus(d("2027-04-10"), now)).toBe("soon");
    expect(expiryStatus(d("2027-04-11"), now)).toBe("ok");
    expect(expiryStatus(null, now)).toBe("none");
  });
  it("FEFO: önce en yakın SKT, SKT'siz en son, geçmiş atlanır", () => {
    const now = new Date("2027-01-10T00:00:00Z");
    const lots = [
      { id: "none", quantity: 10, expiresAt: null, createdAt: d("2026-01-01") },
      { id: "late", quantity: 5, expiresAt: d("2027-09-01"), createdAt: d("2026-01-01") },
      { id: "soon", quantity: 3, expiresAt: d("2027-02-01"), createdAt: d("2026-06-01") },
      { id: "old", quantity: 4, expiresAt: d("2027-01-01"), createdAt: d("2026-01-01") },
    ];
    const r = fefoAllocate(lots, 10, { now });
    expect(r.allocations.map((a) => [a.lot.id, a.qty])).toEqual([
      ["soon", 3],
      ["late", 5],
      ["none", 2],
    ]);
    expect(r.shortage).toBe(0);
    expect(fefoAllocate(lots, 30, { now }).shortage).toBe(12);
    expect(fefoAllocate(lots, 2, { now, includeExpired: true }).allocations[0]!.lot.id).toBe("old");
  });
});
