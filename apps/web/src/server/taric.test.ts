import { describe, expect, it } from "vitest";
import { conditionalDuty, formatDuty, lookupTariff } from "./taric";

const NOW = new Date("2026-11-28T10:00:00Z");

describe("TARIC sorgusu (yerel veri)", () => {
  it("vergi biçimlendirme", () => {
    expect(formatDuty("12.000 % ")).toBe("%12");
    expect(formatDuty("0.000 % + 93.100 EUR DTN ")).toBe("%0 + 93,1 €/100 kg");
    expect(formatDuty("2.000 EUR ")).toBe("2 €");
    expect(conditionalDuty("Cond:  A cert: D-008 (01):7.300 % ; A (01):7.300 % ")).toBe("%7,3");
    expect(conditionalDuty("Cond:  B cert: Y-155 (01):50.000 % ; B (01):0.000 % ")).toBe(
      "%50 / %0",
    );
    expect(conditionalDuty("Cond:  B cert: C-644 (29):; B (09):")).toBeNull();
  });

  it("anti-damping: Türkiye'ye özel koşullu oran ve belge", async () => {
    const r = await lookupTariff("7208100000", NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ad = r.result.measures.find((m) => m.type === "552" && m.origin === "TR");
    expect(ad?.duty).toMatch(/^%\d/);
    expect(ad?.certificates.map((c) => c.code)).toContain("D008");
  });

  it("6302 10 00: Gümrük Birliği satırı fasıl düzeyinden gelir, genel oran ayrıca görünür", async () => {
    const r = await lookupTariff("6302 10 00", NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.code).toBe("6302100000");
    expect(r.result.declarable).toBe(true);
    expect(r.result.headline).toMatchObject({ type: "106", duty: "%0" });
    expect(r.result.thirdCountryDuty).toBe("%12");
    expect(r.result.path[0]!.code).toBe("6300000000");
    const cu = r.result.measures.find((m) => m.type === "106");
    expect(cu?.appliesAt).toBe("6300000000");
    expect(cu?.origin).toBe("TR");
  });

  it("alt kodları olan başlık: beyan edilebilir alt kodları listeler", async () => {
    const r = await lookupTariff("6302", NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.declarable).toBe(false);
    expect(r.result.children.length).toBeGreaterThan(3);
    expect(r.result.children.every((c) => c.code.startsWith("6302"))).toBe(true);
  });

  it("geçersiz ve bulunmayan kodlar", async () => {
    expect((await lookupTariff("63ab", NOW)).ok).toBe(false);
    const r = await lookupTariff("6302999999", NOW);
    expect(r.ok).toBe(false);
  });

  it("tarım ürünü: Gümrük Birliği yoksa Türkiye tercihi veya genel oran", async () => {
    const r = await lookupTariff("0101210000", NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.headline?.type).not.toBe("106");
  });
});
