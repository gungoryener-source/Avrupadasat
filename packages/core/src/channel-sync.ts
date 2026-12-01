/**
 * Pazaryeri senkron kuralları (Faz 8) — tek kaynak: satılabilir stok, yeniden deneme beklemesi,
 * listeleme hazırlığı (GPSR).
 */

/**
 * Kanala bildirilen miktar: toplam − rezerve − SKT'si geçmiş parti − güvenlik tamponu (en az 0).
 * Tampon, depo sayım farkı ve eşzamanlı satışlarda fazla satışı önler.
 */
export function sellableQty(i: {
  quantity: number;
  reserved: number;
  expiredQty: number;
  buffer: number;
}): number {
  return Math.max(0, i.quantity - i.reserved - i.expiredQty - Math.max(0, i.buffer));
}

/** Üstel bekleme: 15 dk, 30 dk, 1 sa … en fazla 24 sa */
export function backoffMs(failCount: number): number {
  const base = 15 * 60_000;
  return Math.min(base * 2 ** Math.max(0, failCount - 1), 24 * 3_600_000);
}

export const TRACKING_MAX_ATTEMPTS = 8;
/** Kanala tek istekte gönderilen en fazla stok kalemi */
export const STOCK_PUSH_BATCH = 50;

/** GPSR ve listeleme için gereken alanlar (Faz 8): eksikse kanala listeleme taslağı gönderilmez */
export function listingProblems(i: {
  ean: string | null;
  priceCents: number | null;
  gpsrManufacturer: string | null;
  gpsrResponsible: string | null;
  contentApproved: boolean;
}): string[] {
  const p: string[] = [];
  if (!i.contentApproved) p.push("Almanca içerik onayı");
  if (!i.ean) p.push("EAN");
  if (!i.priceCents) p.push("satış fiyatı");
  if (!i.gpsrManufacturer?.trim()) p.push("GPSR üretici bilgisi");
  if (!i.gpsrResponsible?.trim()) p.push("GPSR AB sorumlu kişi");
  return p;
}
