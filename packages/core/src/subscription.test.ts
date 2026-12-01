import { describe, expect, it } from "vitest";
import { invoiceLines } from "./billing";
import { packages } from "./pricing";
import {
  cancellationEnd,
  changeEffectiveOn,
  dueReminderLevel,
  periodSegments,
  prorate,
} from "./subscription";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("abonelik", () => {
  it("dönem dilimleri ve kıst ücret", () => {
    const segs = periodSegments(
      [
        { packageCode: "OPERASYON", startsOn: d("2026-01-01"), endsOn: d("2026-11-11") },
        { packageCode: "PAZARA_GIRIS", startsOn: d("2026-11-11"), endsOn: null },
      ],
      d("2026-11-01"),
      d("2026-12-01"),
    );
    expect(segs).toEqual([
      { packageCode: "OPERASYON", days: 10, periodDays: 30 },
      { packageCode: "PAZARA_GIRIS", days: 20, periodDays: 30 },
    ]);
    expect(prorate(34900, 10, 30)).toBe(11633);
    const lines = invoiceLines({
      packageCode: "PAZARA_GIRIS",
      avgPallets: 2,
      inboundCartons: 0,
      ordersShipped: 0,
      preFbaCartons: 0,
      returnsProcessed: 0,
      disbursements: [],
      segments: segs,
    }).filter((l) => l.code === "SUB");
    expect(lines.map((l) => l.description)).toEqual([
      "Operasyon paketi (aylık, 10/30 gün)",
      "Pazara Giriş paketi (aylık, 20/30 gün)",
    ]);
    expect(lines[1]!.totalCents).toBe(Math.round((packages.PAZARA_GIRIS.monthly * 20) / 30));
  });
  it("fesih ve değişiklik yürürlüğü", () => {
    expect(cancellationEnd(d("2026-12-01")).toISOString().slice(0, 10)).toBe("2027-02-01");
    expect(cancellationEnd(d("2026-12-31")).toISOString().slice(0, 10)).toBe("2027-02-01");
    expect(cancellationEnd(d("2027-01-31")).toISOString().slice(0, 10)).toBe("2027-04-01");
    const now = new Date("2026-12-10T15:00:00Z");
    expect(changeEffectiveOn("OPERASYON", "PAZARA_GIRIS", now).toISOString().slice(0, 10)).toBe(
      "2026-12-10",
    );
    expect(changeEffectiveOn("PAZARA_GIRIS", "OPERASYON", now).toISOString().slice(0, 10)).toBe(
      "2027-01-01",
    );
  });
  it("hatırlatma kademeleri", () => {
    const due = d("2026-12-01");
    expect(dueReminderLevel(due, d("2026-12-03"))).toBe(0);
    expect(dueReminderLevel(due, d("2026-12-04"))).toBe(1);
    expect(dueReminderLevel(due, d("2026-12-15"))).toBe(2);
    expect(dueReminderLevel(due, d("2026-12-29"))).toBe(3);
    expect(dueReminderLevel(null)).toBe(0);
  });
});
