import { describe, expect, it } from "vitest";
import {
  chooseCarrier,
  formatDuration,
  isLate,
  nextCutoff,
  orderProfit,
  parsePercentBps,
  previousCutoff,
} from "./fulfillment";

describe("taşıyıcı seçimi", () => {
  it("ağırlık ve ülkeye göre", () => {
    expect(chooseCarrier("de", 800)).toMatchObject({ ok: true, carrier: "Hermes" });
    expect(chooseCarrier("DE", 5_000)).toMatchObject({ ok: true, carrier: "DHL" });
    expect(chooseCarrier("AT", 5_000)).toMatchObject({ ok: true, carrier: "DPD" });
    expect(chooseCarrier("DE", 40_000)).toMatchObject({ ok: false });
    expect(chooseCarrier("CH", 1_000)).toMatchObject({ ok: false });
  });
});

describe("kesim saati 14:00 Berlin", () => {
  it("kış saati (UTC+1): perşembe 12:00 Berlin → aynı gün 14:00", () => {
    const now = new Date("2026-12-03T11:00:00Z");
    expect(nextCutoff(now).toISOString()).toBe("2026-12-03T13:00:00.000Z");
    expect(previousCutoff(now).toISOString()).toBe("2026-12-02T13:00:00.000Z");
  });
  it("yaz saati (UTC+2) ve cuma kesimden sonra → pazartesi", () => {
    expect(nextCutoff(new Date("2027-07-02T13:30:00Z")).toISOString()).toBe(
      "2027-07-05T12:00:00.000Z",
    );
  });
  it("hafta sonu: cumartesi → önceki kesim cuma", () => {
    const sat = new Date("2026-12-05T10:00:00Z");
    expect(previousCutoff(sat).toISOString()).toBe("2026-12-04T13:00:00.000Z");
    expect(nextCutoff(sat).toISOString()).toBe("2026-12-07T13:00:00.000Z");
  });
  it("gecikme: son kesimden önce gelip gönderilmeyen", () => {
    const now = new Date("2026-12-03T15:00:00Z"); // perşembe 16:00 Berlin
    expect(isLate(new Date("2026-12-03T12:00:00Z"), now)).toBe(true);
    expect(isLate(new Date("2026-12-03T14:00:00Z"), now)).toBe(false);
    expect(formatDuration(125 * 60_000)).toBe("2 sa 05 dk");
  });
});

describe("sipariş kârı", () => {
  it("komisyon, maliyet, hizmet ve kargo düşülür; maliyet yoksa kâr yok", () => {
    const p = orderProfit({
      revenueCents: 10_000,
      commissionBps: 1500,
      productCostCents: 3_000,
      fulfillmentCents: 210,
      shippingCents: 590,
    });
    expect(p).toMatchObject({ commissionCents: 1500, netCents: 4700 });
    expect(
      orderProfit({
        revenueCents: 1,
        commissionBps: 0,
        productCostCents: null,
        fulfillmentCents: 0,
        shippingCents: 0,
      }).netCents,
    ).toBeNull();
    expect(parsePercentBps("15,5")).toBe(1550);
    expect(parsePercentBps("%7")).toBe(700);
    expect(parsePercentBps("abc")).toBeUndefined();
    expect(parsePercentBps("60")).toBeUndefined();
  });
});
