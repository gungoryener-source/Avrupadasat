import { describe, expect, it } from "vitest";
import {
  agingBucket,
  businessDaysBetween,
  mrr,
  shipDeadline,
  shippedOnTime,
  slaMetrics,
} from "./reports";

const t = (s: string) => new Date(s);

describe("rapor kuralları", () => {
  it("iş günü: hafta sonu sayılmaz", () => {
    // Cuma 10:00 → Pazartesi 10:00 = 1 iş günü
    expect(businessDaysBetween(t("2026-12-04T10:00:00Z"), t("2026-12-07T10:00:00Z"))).toBe(1);
    expect(businessDaysBetween(t("2026-12-07T00:00:00Z"), t("2026-12-09T12:00:00Z"))).toBe(2.5);
    expect(businessDaysBetween(t("2026-12-09T00:00:00Z"), t("2026-12-08T00:00:00Z"))).toBe(0);
  });
  it("kargo son anı: kesimden önce aynı gün, sonra ertesi iş günü (Berlin)", () => {
    // Perşembe 12:00 Berlin (11:00Z) → aynı gün 24:00 Berlin (23:00Z)
    expect(shipDeadline(t("2026-12-03T11:00:00Z")).toISOString()).toBe("2026-12-03T23:00:00.000Z");
    // Cuma 15:00 Berlin → pazartesi gece yarısı
    expect(shipDeadline(t("2026-12-04T14:00:00Z")).toISOString()).toBe("2026-12-07T23:00:00.000Z");
    expect(shippedOnTime(t("2026-12-03T11:00:00Z"), t("2026-12-03T16:00:00Z"))).toBe(true);
    expect(shippedOnTime(t("2026-12-03T11:00:00Z"), t("2026-12-04T08:00:00Z"))).toBe(false);
  });
  it("SLA özeti, yaşlandırma, MRR", () => {
    const r = slaMetrics({
      receipts: [
        { arrivedAt: t("2026-12-07T08:00:00Z"), receivedAt: t("2026-12-08T08:00:00Z") },
        { arrivedAt: t("2026-12-07T08:00:00Z"), receivedAt: t("2026-12-11T08:00:00Z") },
      ],
      orders: [{ orderedAt: t("2026-12-03T11:00:00Z"), shippedAt: t("2026-12-03T16:00:00Z") }],
      returns: [],
    });
    expect(r.receiving).toEqual({ count: 2, avgDays: 2.5, withinPct: 50 });
    expect(r.shipping.onTimePct).toBe(100);
    expect(r.returns.avgDays).toBeNull();
    const now = t("2026-12-31T00:00:00Z");
    expect(agingBucket(t("2027-01-10T00:00:00Z"), now)).toBe("not_due");
    expect(agingBucket(t("2026-12-20T00:00:00Z"), now)).toBe("d1_30");
    expect(agingBucket(t("2026-09-01T00:00:00Z"), now)).toBe("d90p");
    expect(
      mrr([
        { packageCode: "OPERASYON", palletsInUse: 0 },
        { packageCode: "BASLANGIC", palletsInUse: 0 },
        { packageCode: null, palletsInUse: 3 },
      ]),
    ).toBe(34900);
  });
});
