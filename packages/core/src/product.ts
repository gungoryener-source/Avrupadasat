/**
 * Ürün kartı alanları — doğrulama ve CSV eşlemesi (tek kaynak: form, CSV içe aktarma, API).
 * Para değerleri euro CENT olarak saklanır (float yok). Ağırlık gram, ölçü milimetre.
 */
import { productCategories } from "./categories";

export const PRODUCT_FIELDS = [
  "hsCode",
  "originCountry",
  "netWeightG",
  "grossWeightG",
  "lengthMm",
  "widthMm",
  "heightMm",
  "costCents",
  "priceCents",
  "gpsrManufacturer",
  "gpsrResponsible",
  "gpsrWarnings",
  "category",
] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];
export type ProductValues = Partial<Record<ProductField, string | number | null>>;

export const PRODUCT_FIELD_LABEL: Record<ProductField, string> = {
  hsCode: "GTİP / HS kodu",
  originCountry: "Menşe ülkesi",
  netWeightG: "Net ağırlık (g)",
  grossWeightG: "Brüt ağırlık (g)",
  lengthMm: "Uzunluk (mm)",
  widthMm: "Genişlik (mm)",
  heightMm: "Yükseklik (mm)",
  costCents: "Birim maliyet (€)",
  priceCents: "Satış fiyatı (€)",
  gpsrManufacturer: "Üretici (ad, adres)",
  gpsrResponsible: "AB sorumlu kişi",
  gpsrWarnings: "Güvenlik uyarıları",
  category: "Kategori",
};

/**
 * CSV başlıkları → alan. Başlıklar csvObjects'te küçük harfe çevrilip Türkçe harfler sadeleştirilir
 * ve harf/rakam dışı karakterler atılır (ör. "Net (g)" → "netg", "Menşei" → "mensei").
 */
export const PRODUCT_CSV_HEADERS: Record<string, ProductField> = {
  gtip: "hsCode",
  hs: "hsCode",
  hskodu: "hsCode",
  mensei: "originCountry",
  netg: "netWeightG",
  netagirlik: "netWeightG",
  brutg: "grossWeightG",
  brutagirlik: "grossWeightG",
  uzunlukmm: "lengthMm",
  genislikmm: "widthMm",
  yukseklikmm: "heightMm",
  maliyet: "costCents",
  fiyat: "priceCents",
  satisfiyati: "priceCents",
  uretici: "gpsrManufacturer",
  absorumlu: "gpsrResponsible",
  uyari: "gpsrWarnings",
  uyarilar: "gpsrWarnings",
  kategori: "category",
};

/** Doğrulanmış ürün verisi (Prisma'ya doğrudan yazılabilir) */
export interface ProductData {
  hsCode?: string | null;
  originCountry?: string | null;
  netWeightG?: number | null;
  grossWeightG?: number | null;
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  costCents?: number | null;
  priceCents?: number | null;
  gpsrManufacturer?: string | null;
  gpsrResponsible?: string | null;
  gpsrWarnings?: string | null;
  category?: string | null;
}

const INT_FIELDS: ProductField[] = [
  "netWeightG",
  "grossWeightG",
  "lengthMm",
  "widthMm",
  "heightMm",
];
const CENT_FIELDS: ProductField[] = ["costCents", "priceCents"];
const TEXT_MAX: Partial<Record<ProductField, number>> = {
  gpsrManufacturer: 300,
  gpsrResponsible: 300,
  gpsrWarnings: 1000,
};

/**
 * "12,50" / "12.50" / "1.234,56" → 1250 / 123456 cent. Float aritmetiği kullanılmaz:
 * tam ve ondalık kısım ayrı ayrı okunur.
 */
export function parseEuroToCents(raw: string): number | null {
  let s = raw.trim().replace(/\s|€/g, "");
  if (!s) return null;
  // Son ayraç ondalık ayraç sayılır; diğerleri binlik
  const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  let whole = s;
  let frac = "";
  if (last >= 0 && s.length - last - 1 <= 2) {
    whole = s.slice(0, last);
    frac = s.slice(last + 1);
  }
  // Binlik ayraç yalnız 3'lü gruplarda geçerli ("1,2,3" gibi belirsiz girişler reddedilir)
  if (!/^\d+$/.test(whole) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return null;
  whole = whole.replace(/[.,]/g, "");
  if (!/^\d+$/.test(whole) || !/^\d{0,2}$/.test(frac)) return null;
  s = `${whole}${frac.padEnd(2, "0")}`;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

export function formatCents(cents: number | null | undefined): string {
  if (cents == null) return "";
  const neg = cents < 0;
  const a = Math.abs(cents);
  return `${neg ? "-" : ""}${Math.floor(a / 100)},${String(a % 100).padStart(2, "0")}`;
}

/** Tek alanı doğrular; boş değer null (alanı temizler) */
export function normalizeProductField(
  field: ProductField,
  raw: string | number | null | undefined,
): { ok: true; value: string | number | null } | { ok: false; error: string } {
  const v = raw == null ? "" : String(raw).trim();
  if (!v) return { ok: true, value: null };
  const label = PRODUCT_FIELD_LABEL[field];
  if (field === "hsCode") {
    const d = v.replace(/[\s.]/g, "");
    return /^\d{6,10}$/.test(d)
      ? { ok: true, value: d }
      : { ok: false, error: `${label}: 6–10 rakam` };
  }
  if (field === "originCountry") {
    const c = v.toUpperCase();
    return /^[A-Z]{2}$/.test(c)
      ? { ok: true, value: c }
      : { ok: false, error: `${label}: iki harfli ülke kodu (ör. TR)` };
  }
  if (INT_FIELDS.includes(field)) {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 10_000_000
      ? { ok: true, value: n }
      : { ok: false, error: `${label}: pozitif tam sayı` };
  }
  if (CENT_FIELDS.includes(field)) {
    const c = typeof raw === "number" ? raw : parseEuroToCents(v);
    return c != null && c >= 0 && c <= 100_000_000
      ? { ok: true, value: c }
      : { ok: false, error: `${label}: geçerli bir tutar (ör. 12,50)` };
  }
  if (field === "category")
    return (productCategories as readonly string[]).includes(v)
      ? { ok: true, value: v }
      : { ok: false, error: `${label}: ${productCategories.join(", ")}` };
  const max = TEXT_MAX[field] ?? 200;
  return v.length <= max
    ? { ok: true, value: v }
    : { ok: false, error: `${label}: en çok ${max} karakter` };
}

/** Birden çok alan; yalnız verilen alanlar döner. Hatalar alan bazında. */
export function normalizeProduct(input: ProductValues): {
  data: ProductData;
  errors: Partial<Record<ProductField, string>>;
} {
  const data: Record<string, string | number | null> = {};
  const errors: Partial<Record<ProductField, string>> = {};
  for (const f of PRODUCT_FIELDS) {
    if (!(f in input)) continue;
    const r = normalizeProductField(f, input[f]);
    if (r.ok) data[f] = r.value;
    else errors[f] = r.error;
  }
  if (
    typeof data.netWeightG === "number" &&
    typeof data.grossWeightG === "number" &&
    data.netWeightG > data.grossWeightG
  )
    errors.netWeightG = "Net ağırlık brütten büyük olamaz";
  return { data: data as ProductData, errors };
}
