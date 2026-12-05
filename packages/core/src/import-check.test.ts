import { describe, expect, it } from "vitest";
import {
  gtipRules,
  importSteps,
  mergeChecklist,
  normalizeGtip,
  percentFromDuty,
} from "./import-check";

const ctx = { consumer: true, electric: false, battery: false, foodContact: false };
const ids = (code: string, c = ctx) => gtipRules(normalizeGtip(code)!, c).map((i) => i.id);

describe("GTİP normalizasyonu", () => {
  it("Türk 12 haneli GTİP: ilk 8 hane KN, TARIC sorgusu 8 hane + 00", () => {
    expect(normalizeGtip("8516.60.10.00.11")).toMatchObject({
      digits: "851660100011",
      chapter: "85",
      heading: "8516",
      cn8: "85166010",
      taric10: "8516601000",
    });
  });
  it("4 haneli pozisyon kabul edilir; geçersizler reddedilir", () => {
    expect(normalizeGtip("6302")).toMatchObject({ cn8: null, taric10: "6302000000" });
    expect(normalizeGtip("12")).toBeNull();
    expect(normalizeGtip("abcd")).toBeNull();
    expect(normalizeGtip("9901")).toBeNull();
  });
});

describe("GTİP kuralları", () => {
  it("tekstil: A.TR ve lif etiketi", () => {
    expect(ids("6302 10 00")).toEqual(expect.arrayContaining(["customs-atr", "textile"]));
    expect(ids("6302 10 00")).not.toContain("cbam");
  });
  it("tarım ürünü: A.TR yok, menşe ispatı; hayvansal üründe veteriner kontrolü", () => {
    const r = ids("0406 90");
    expect(r).toEqual(expect.arrayContaining(["customs-agri", "vet", "food-business"]));
    expect(r).not.toContain("customs-atr");
  });
  it("çelik: AKÇT uyarısı ve CBAM", () => {
    expect(ids("7308 90")).toEqual(expect.arrayContaining(["customs-ecsc", "cbam"]));
  });
  it("alüminyum mutfak eşyası: CBAM ve gıdayla temas", () => {
    expect(ids("7615 10")).toEqual(expect.arrayContaining(["cbam", "fcm", "customs-atr"]));
  });
  it("ahşap mobilya: EUDR ve mobilya maddesi", () => {
    expect(ids("9403 60")).toEqual(expect.arrayContaining(["eudr", "furniture"]));
  });
  it("elektrikli ısıtıcı: CE, WEEE; pil cevabıyla pil kaydı", () => {
    expect(ids("8516 60", { ...ctx, battery: true })).toEqual(
      expect.arrayContaining(["ce", "weee", "batt"]),
    );
  });
  it("kozmetik ayrı, kimyasal (REACH) kozmetiğe uygulanmaz", () => {
    expect(ids("3304 99")).toContain("cosmetics");
    expect(ids("3304 99")).not.toContain("reach");
    expect(ids("3208 10")).toContain("reach");
  });
});

describe("kontrol listesi birleştirme", () => {
  it("aynı kimlikte GTİP maddesi kazanır, genel GTİP maddesi düşer", () => {
    const base = [
      { id: "textile", title: "eski", why: "", level: "gerekli" as const },
      { id: "customs", title: "GTİP", why: "", level: "kontrol" as const },
    ];
    const merged = mergeChecklist(base, gtipRules(normalizeGtip("6302")!, ctx));
    expect(merged.find((i) => i.id === "textile")!.title).toContain("1007/2011");
    expect(merged.some((i) => i.id === "customs")).toBe(false);
    expect(merged.some((i) => i.id === "customs-atr")).toBe(true);
  });
  it("GTİP yoksa liste değişmez", () => {
    const base = [{ id: "customs", title: "x", why: "", level: "kontrol" as const }];
    expect(mergeChecklist(base, [])).toBe(base);
  });
});

describe("ithalat adımları ve oran", () => {
  it("tarım ürününde A.TR yerine menşe ispatı", () => {
    const s = importSteps(normalizeGtip("0406")!, { stockInGermany: true });
    expect(s.find((x) => x.title === "Belgeler")!.detail).toContain("EUR.1");
    expect(s.some((x) => x.title.startsWith("Depoya"))).toBe(true);
  });
  it("yüzde oran ayrıştırılır, özgül vergi ayrıştırılmaz", () => {
    expect(percentFromDuty("%12")).toBe(12);
    expect(percentFromDuty("%3,5")).toBe(3.5);
    expect(percentFromDuty("%0")).toBe(0);
    expect(percentFromDuty("93,1 €/100 kg")).toBeNull();
    expect(percentFromDuty(null)).toBeNull();
  });
});
