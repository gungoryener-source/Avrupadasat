import { describe, expect, it } from "vitest";
import { nextFollowUp, type FollowUpState } from "./followup";
import { berlinToUtc, buildIcs, validDay } from "./appointment";

const D = 86_400_000;
const anchor = new Date("2026-12-01T09:00:00Z");
const base: FollowUpState = {
  kind: "report",
  anchorAt: anchor,
  step: 0,
  stoppedAt: null,
  unsubscribedAt: null,
  marketingConsent: true,
  quoteValidUntil: null,
  expiryNoticeSent: false,
};
const at = (days: number) => new Date(anchor.getTime() + days * D);

describe("takip e-postaları", () => {
  it("izinli talep: +2/+7/+14 gün dizisi, sonra durur", () => {
    expect(nextFollowUp(base, at(1))).toEqual({ send: false });
    expect(nextFollowUp(base, at(2))).toEqual({
      send: true,
      type: "sequence",
      kind: "report",
      step: 1,
    });
    expect(nextFollowUp({ ...base, step: 1 }, at(6))).toEqual({ send: false });
    expect(nextFollowUp({ ...base, step: 1 }, at(7))).toMatchObject({ step: 2 });
    expect(nextFollowUp({ ...base, step: 2 }, at(14))).toMatchObject({ step: 3 });
    expect(nextFollowUp({ ...base, step: 3 }, at(30))).toEqual({ send: false });
  });

  it("durdurulmuş, çıkmış veya dizisiz talebe gönderilmez", () => {
    expect(nextFollowUp({ ...base, stoppedAt: at(1) }, at(3)).send).toBe(false);
    expect(nextFollowUp({ ...base, unsubscribedAt: at(1) }, at(3)).send).toBe(false);
    expect(nextFollowUp({ ...base, kind: null }, at(3)).send).toBe(false);
  });

  it("izinsiz talep: dizi yok; yalnız teklifin bitiminden 2 gün önce tek hatırlatma", () => {
    const q: FollowUpState = {
      ...base,
      kind: "quote",
      marketingConsent: false,
      quoteValidUntil: at(30),
    };
    expect(nextFollowUp(q, at(2)).send).toBe(false);
    expect(nextFollowUp(q, at(27.9)).send).toBe(false);
    expect(nextFollowUp(q, at(28.5))).toEqual({ send: true, type: "expiry" });
    expect(nextFollowUp({ ...q, expiryNoticeSent: true }, at(29)).send).toBe(false);
    expect(nextFollowUp(q, at(31)).send).toBe(false);
    expect(nextFollowUp({ ...q, kind: "report" }, at(28.5)).send).toBe(false);
  });

  it("izinli teklif dizisi, teklifin süresi dolunca durur", () => {
    const q = { ...base, kind: "quote" as const, quoteValidUntil: at(10), step: 2 };
    expect(nextFollowUp(q, at(14)).send).toBe(false);
  });
});

describe("randevu", () => {
  it("Berlin saati UTC'ye: kış +1, yaz +2", () => {
    expect(berlinToUtc("2026-12-03", "10:00").toISOString()).toBe("2026-12-03T09:00:00.000Z");
    expect(berlinToUtc("2027-07-01", "10:00").toISOString()).toBe("2027-07-01T08:00:00.000Z");
  });

  it("gün kuralı: hafta içi, yarından 30 gün içi", () => {
    const now = new Date("2026-12-01T10:00:00Z"); // Salı
    expect(validDay("2026-12-01", now)).toBe(false); // bugün
    expect(validDay("2026-12-02", now)).toBe(true);
    expect(validDay("2026-12-05", now)).toBe(false); // Cumartesi
    expect(validDay("2026-12-31", now)).toBe(true);
    expect(validDay("2027-01-04", now)).toBe(false); // 34 gün
    expect(validDay("2026-02-30", now)).toBe(false);
    expect(validDay("x", now)).toBe(false);
  });

  it(".ics dosyası UTC zamanlı ve kaçışlı", () => {
    const ics = buildIcs({
      uid: "a1@x",
      start: berlinToUtc("2026-12-03", "10:00"),
      summary: "Görüşme; ön",
      description: "Satır 1\nSatır 2",
      organizerName: "Avrupadasat",
      now: new Date("2026-12-01T00:00:00Z"),
    });
    expect(ics).toContain("DTSTART:20261203T090000Z");
    expect(ics).toContain("DTEND:20261203T093000Z");
    expect(ics).toContain(String.raw`SUMMARY:Görüşme\; ön`);
    expect(ics).toContain("DESCRIPTION:Satır 1\\nSatır 2");
    expect(ics.split("\r\n")[0]).toBe("BEGIN:VCALENDAR");
  });
});
