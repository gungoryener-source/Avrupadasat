/**
 * İade kuralları (tek kaynak): neden kodları, süre, posta kodu karşılaştırma, iade oranı.
 * Alıcıya dönük metinler Almanca, panel metinleri Türkçe.
 */

export const RETURN_REASONS = [
  "DEFECTIVE",
  "DAMAGED_IN_TRANSIT",
  "WRONG_ITEM",
  "NOT_AS_DESCRIBED",
  "SIZE",
  "CHANGED_MIND",
  "LATE",
  "OTHER",
] as const;
export type ReturnReasonCode = (typeof RETURN_REASONS)[number];

export const RETURN_REASON_DE: Record<ReturnReasonCode, string> = {
  DEFECTIVE: "Artikel ist defekt",
  DAMAGED_IN_TRANSIT: "Beim Versand beschädigt",
  WRONG_ITEM: "Falscher Artikel geliefert",
  NOT_AS_DESCRIBED: "Entspricht nicht der Beschreibung",
  SIZE: "Größe / Passform stimmt nicht",
  CHANGED_MIND: "Gefällt mir nicht / nicht mehr benötigt",
  LATE: "Lieferung kam zu spät",
  OTHER: "Sonstiger Grund",
};

export const RETURN_REASON_TR: Record<ReturnReasonCode, string> = {
  DEFECTIVE: "Kusurlu",
  DAMAGED_IN_TRANSIT: "Kargoda hasar",
  WRONG_ITEM: "Yanlış ürün",
  NOT_AS_DESCRIBED: "Açıklamaya uymuyor",
  SIZE: "Beden / ölçü",
  CHANGED_MIND: "Vazgeçti",
  LATE: "Geç teslim",
  OTHER: "Diğer",
};

/** Fotoğraf istenen nedenler (hasar/kusur kanıtı; zorunlu değil, önerilir) */
export const PHOTO_SUGGESTED: readonly ReturnReasonCode[] = [
  "DEFECTIVE",
  "DAMAGED_IN_TRANSIT",
  "WRONG_ITEM",
];

/** Satıcı/depo kaynaklı nedenler (kalite ve operasyon raporunda ayrı izlenir) */
export const SELLER_FAULT: readonly ReturnReasonCode[] = [
  "DEFECTIVE",
  "DAMAGED_IN_TRANSIT",
  "WRONG_ITEM",
  "NOT_AS_DESCRIBED",
  "LATE",
];

export function isReturnReason(v: string): v is ReturnReasonCode {
  return (RETURN_REASONS as readonly string[]).includes(v);
}

/**
 * Kargolamadan itibaren iade talebi açılabilecek gün sayısı.
 * TODO(verify): Yasal cayma süresi teslimden itibaren 14 gündür (BGB §355); süre firmanın iade
 * politikasına göre uzatılabilir. 30 gün teslim gecikmesi payıyla seçilmiş geçici değerdir.
 */
export const RETURN_WINDOW_DAYS = 30;

export function returnWindowOpen(shippedAt: Date | null, now = new Date()): boolean {
  if (!shippedAt) return false;
  return now.getTime() - shippedAt.getTime() <= RETURN_WINDOW_DAYS * 86_400_000;
}

/** Posta kodu karşılaştırması: boşluk/tire yok sayılır, büyük-küçük harf duyarsız */
export function normalizeZip(z: string): string {
  return z.replace(/[\s-]/g, "").toUpperCase();
}

export function zipMatches(a: string, b: string): boolean {
  const x = normalizeZip(a);
  return x.length >= 3 && x === normalizeZip(b);
}

/** Sipariş numarası girişi: boşluklar atılır (pazaryeri biçimleri korunur) */
export function normalizeOrderNo(s: string): string {
  return s.trim().replace(/\s+/g, "").slice(0, 64);
}

/** İade kodu: R- + 8 karakter (karışabilecek 0/O, 1/I yok) */
const RMA_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export function rmaCode(random: (n: number) => number): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += RMA_ALPHABET[random(RMA_ALPHABET.length)];
  return `R-${s}`;
}

/** İade oranı (‰ hassasiyetle yüzde); gönderilmemişse null */
export function returnRate(returned: number, shipped: number): number | null {
  if (shipped <= 0) return null;
  return Math.round((returned / shipped) * 1000) / 10;
}
