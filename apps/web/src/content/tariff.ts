/**
 * Tarife numarasıyla resmî kaynaklarda ithalat sorgusu (Türkiye → Almanya).
 * Bağlantı biçimleri 28.11.2026'da gerçek kullanım örnekleriyle doğrulandı:
 * - Access2Markets "My Trade Assistant" sonuç sayfası: results?product=<HS6>&origin=TR&destination=DE
 * - TARIC önlem sorgusu: dds2/taric/measures.jsp?Taric=<10 hane>&Area=TR
 * Sonuçlar resmî ama bağlayıcı değildir; kesin sınıflandırma gümrük müşaviri veya vZTA ile yapılır.
 */

export const A2M_HOME = "https://trade.ec.europa.eu/access-to-markets/en/home";
export const TARIC_HOME =
  "https://ec.europa.eu/taxation_customs/dds2/taric/taric_consultation.jsp?Lang=en";

export type TariffParse =
  | { ok: true; digits: string; hs6: string; taric10: string; chapter: number }
  | { ok: false; error: string };

/** "6302.10.00", "6302 10 00 90" gibi yazımları rakamlara indirir ve doğrular */
export function parseTariffCode(input: string): TariffParse {
  const digits = input.replace(/[\s.\-/]/g, "");
  if (!digits) return { ok: false, error: "Tarife numarasını girin." };
  if (!/^\d+$/.test(digits))
    return { ok: false, error: "Tarife numarası yalnız rakamlardan oluşur." };
  if (digits.length < 6 || digits.length > 10)
    return { ok: false, error: "En az 6, en çok 10 hane girin (ör. 6302 10 00)." };
  const chapter = Number(digits.slice(0, 2));
  if (chapter < 1 || chapter > 97)
    return { ok: false, error: "Geçersiz fasıl (ilk 2 hane 01–97)." };
  return { ok: true, digits, hs6: digits.slice(0, 6), taric10: digits.padEnd(10, "0"), chapter };
}

/** YYYYMMDD (TARIC sorgu tarihi) */
export function taricDate(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

export function a2mUrl(hs6: string, origin = "TR", destination = "DE"): string {
  const q = new URLSearchParams({ product: hs6, origin, destination });
  return `https://trade.ec.europa.eu/access-to-markets/en/results?${q}`;
}

export function taricUrl(taric10: string, area = "TR", date = new Date()): string {
  const q = new URLSearchParams({
    Lang: "en",
    Taric: taric10,
    Area: area,
    Domain: "TARIC",
    SimDate: taricDate(date),
    Expand: "true",
    Offset: "0",
  });
  return `https://ec.europa.eu/taxation_customs/dds2/taric/measures.jsp?${q}`;
}

/**
 * Gümrük Birliği ön ipucu (fasıl bazlı kaba ayrım). AB–Türkiye Gümrük Birliği sanayi ürünlerini
 * kapsar (A.TR); tarım temel ürünleri ile kömür-çelik (AKÇT) ürünleri kapsam dışıdır.
 * TODO(verify): Fasıl eşlemesi kaba bir ön ayrımdır; işlenmiş tarım ürünleri (fasıl 1–24'te)
 * kısmen Gümrük Birliği'ne girer, AKÇT ürünleri fasıl 72'nin ve 73'ün yalnız bir kısmıdır.
 */
export function customsUnionHint(chapter: number): {
  kind: "atr" | "agri" | "steel";
  text: string;
} {
  if (chapter <= 24)
    return {
      kind: "agri",
      text: "Tarım/gıda faslı: Gümrük Birliği'nin (A.TR) kapsamında olmayabilir; tercihli tarife için EUR.1 ve kotalar sorgu sonucunda kontrol edilmeli.",
    };
  if (chapter === 72 || chapter === 73)
    return {
      kind: "steel",
      text: "Demir-çelik faslı: Bazı ürünler Gümrük Birliği dışındadır (AKÇT); EUR.1, kota ve korunma önlemleri sorgu sonucunda kontrol edilmeli.",
    };
  return {
    kind: "atr",
    text: "Sanayi ürünü: AB–Türkiye Gümrük Birliği kapsamında, A.TR dolaşım belgesiyle genelde gümrük vergisi ödenmez. Anti-damping gibi ek önlemler sorgu sonucunda görünür.",
  };
}
