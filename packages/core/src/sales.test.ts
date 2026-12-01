import { describe, expect, it } from "vitest";
import {
  formatDuration,
  funnel,
  leadSource,
  reportDueAt,
  reportSla,
  validateTransition,
  type FunnelLead,
  type LeadStage,
} from "./sales";

const H = 3_600_000;

describe("satış hattı kuralları", () => {
  it("rapor süresi 48 saat; aşamaya göre sayaç işler", () => {
    const created = new Date("2026-12-01T10:00:00Z");
    const due = reportDueAt(created);
    expect(due.toISOString()).toBe("2026-12-03T10:00:00.000Z");
    expect(reportSla("NEW", due, new Date(+created + 10 * H))).toEqual({
      state: "ok",
      hoursLeft: 38,
    });
    expect(reportSla("CONTACTED", due, new Date(+created + 40 * H)).state).toBe("soon");
    expect(reportSla("REPORT_IN_PROGRESS", due, new Date(+created + 50 * H))).toEqual({
      state: "late",
      hoursLeft: -2,
    });
    // Rapor gönderildiyse sayaç durur
    expect(reportSla("REPORT_SENT", due, new Date(+created + 50 * H)).state).toBe("done");
    expect(reportSla("NEW", null).state).toBe("done");
  });

  it("kaybedildi için neden zorunlu ve geçerli olmalı", () => {
    expect(validateTransition("LOST", null)).toEqual({
      ok: false,
      error: "Kaybedilme nedeni seçin",
    });
    expect(validateTransition("LOST", "UYDURMA").ok).toBe(false);
    expect(validateTransition("LOST", "PRICE").ok).toBe(true);
    expect(validateTransition("QUOTED", null).ok).toBe(true);
  });

  it("süre biçimi ve kaynak", () => {
    expect(formatDuration(3 * H)).toBe("3 sa");
    expect(formatDuration(48 * H)).toBe("2 g");
    expect(formatDuration(52 * H)).toBe("2 g 4 sa");
    expect(formatDuration(-5)).toBe("0 sa");
    expect(leadSource({ gclid: "x", utmSource: "fb" })).toBe("Google Ads");
    expect(leadSource({ fbclid: "y" })).toBe("Meta");
    expect(leadSource({ utmSource: " linkedin " })).toBe("linkedin");
    expect(leadSource({})).toBe("Doğrudan");
  });

  it("huni: aşamaya ulaşanlar geçmişten sayılır, oranlar ve kapanış süresi", () => {
    const d = (day: number) => new Date(Date.UTC(2026, 10, day));
    const mk = (
      status: LeadStage,
      reached: LeadStage[],
      o: Partial<FunnelLead> = {},
    ): FunnelLead => ({
      createdAt: d(1),
      status,
      closedAt: null,
      lostReason: null,
      source: "Google Ads",
      campaign: null,
      reached: new Set([...reached, status]),
      ...o,
    });
    const leads = [
      mk("NEW", []),
      mk("REPORT_SENT", ["NEW"]),
      // Teklif verilip kaybedilen: rapor ve teklif aşamasına ulaşmış sayılır
      mk("LOST", ["NEW", "REPORT_SENT", "QUOTED"], { lostReason: "PRICE", closedAt: d(9) }),
      mk("WON", ["NEW", "REPORT_SENT", "QUOTED"], {
        closedAt: d(11),
        source: "Doğrudan",
        campaign: "kis-2026",
        variant: "amazon-almanya:b",
      }),
    ];
    const f = funnel(leads);
    expect(f.total).toMatchObject({ leads: 4, reports: 3, quotes: 2, won: 1, lost: 1 });
    expect(f.total.winRatePct).toBe(25);
    expect(f.conversion).toEqual({ leadToReport: 75, reportToQuote: 66.7, quoteToWon: 50 });
    expect(f.avgDaysToWin).toBe(10);
    expect(f.bySource.map((r) => [r.key, r.leads])).toEqual([
      ["Google Ads", 3],
      ["Doğrudan", 1],
    ]);
    expect(f.byCampaign).toEqual([expect.objectContaining({ key: "kis-2026", won: 1 })]);
    expect(f.byVariant).toEqual([expect.objectContaining({ key: "amazon-almanya:b", won: 1 })]);
    expect(f.lostReasons).toEqual([{ code: "PRICE", label: "Fiyat yüksek bulundu", count: 1 }]);
  });

  it("boş huni sıfıra bölmez", () => {
    const f = funnel([]);
    expect(f.conversion).toEqual({ leadToReport: 0, reportToQuote: 0, quoteToWon: 0 });
    expect(f.avgDaysToWin).toBeNull();
  });
});
