/**
 * Site ve e-posta metinleri için yasak ifadeler (CLAUDE.md § 7c) — tek kaynak.
 * Derleme öncesi kontrol (apps/web/scripts/build-check.ts) ve birim testi bu listeyi kullanır.
 */

export const FORBIDDEN_PHRASES = [
  "devlet depo kiranızı öder",
  "devlet depo kiranizi oder",
  "%50 depo kira desteği",
  "% 50 depo kira desteği",
  "yüzde 50 depo kira desteği",
  "bakanlık onaylı",
  "gümrüksüz satış",
] as const;

/** Destekler hakkında izin verilen tek kalıp */
export const SUPPORT_STATEMENT =
  "Uygun firmalar için başvuruda rehberlik; destekler ön onaya ve uygunluğa bağlıdır.";

const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");

/** Metinde geçen yasak ifadeler (Türkçe büyük/küçük harf duyarsız) */
export function findForbidden(text: string): string[] {
  const t = norm(text);
  return FORBIDDEN_PHRASES.filter((p) => t.includes(norm(p)));
}
