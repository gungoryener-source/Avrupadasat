/**
 * Dropshipping (müşteriler için) — tek kaynak.
 *
 * Kapsam kararları (kullanıcı adına verildi, final raporda listelenir):
 * - Stok tedarikçide (çoğunlukla Türkiye); aynı firmada depo + dropship ürünleri birlikte olabilir.
 * - Siparişler firmanın mevcut kanallarından gelir (Amazon, eBay, Shopify, elle/B2B).
 * - Tedarikçi doğrudan alıcıya gönderir; platform tedarikçi siparişini (PO) üretir, tedarikçi
 *   portalından takip numarasını alır ve kanala bildirir.
 * - Satıcı platform müşterisidir; müşteriler arası pazar yeri yoktur.
 * - Tedarikçiye ödeme platform dışındadır; maliyet yalnız kayıt amaçlıdır.
 *
 * TODO(verify): gümrük müşaviri / vergi danışmanı — Türkiye'den AB tüketicisine doğrudan paket
 * (düşük değerli gönderiler, IOSS, ithalatçı modeli K0-1, A.TR), ambalaj/WEEE yükümlülüğü
 * kimde; avukat — tedarikçinin alıcı adresini işlemesi (alt işleyen / AVV).
 */

/** Tedarikçinin gönderim süresi aşılınca hatırlatılır */
export const DROPSHIP_DEFAULT_LEAD_DAYS = 3;

/** 150 € (gerçek değer) altı paketler AB'de farklı gümrük/KDV usulüne tabidir (IOSS) */
export const LOW_VALUE_CONSIGNMENT_CENTS = 15_000;

export interface SplitLine {
  sku: string;
  quantity: number;
  priceCents: number;
}

/** Sipariş satırlarını depodan ve tedarikçiden gönderilecek olarak ayırır */
export function splitOrderLines<L extends SplitLine>(
  lines: L[],
  dropship: ReadonlyMap<string, string>,
): { warehouse: L[]; bySupplier: Map<string, L[]> } {
  const warehouse: L[] = [];
  const bySupplier = new Map<string, L[]>();
  for (const l of lines) {
    const sup = dropship.get(l.sku);
    if (!sup) warehouse.push(l);
    else bySupplier.set(sup, [...(bySupplier.get(sup) ?? []), l]);
  }
  return { warehouse, bySupplier };
}

/** Tedarikçi portalındaki gümrük uyarısı (alıcıya doğrudan AB dışından paket) */
export function customsNotice(valueCents: number): string {
  return valueCents <= LOW_VALUE_CONSIGNMENT_CENTS
    ? "Gönderi değeri 150 € veya altında: AB'de düşük değerli gönderi usulü (IOSS) ve paket başına gümrük işlemleri uygulanabilir. Gönderim öncesi satıcı firmanın gümrük ayarlarını kontrol edin."
    : "Gönderi değeri 150 €'nun üzerinde: alıcı ülkede standart gümrük beyanı ve ithalat KDV'si gerekir. A.TR belgesi ve ticari faturayı pakete ekleyin.";
}
