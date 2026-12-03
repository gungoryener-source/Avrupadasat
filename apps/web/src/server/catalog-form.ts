/**
 * Ürün formunu (tedarikçi ve ekip ortak) productInput biçimine çevirir.
 * Varyant alanları `v{i}_{alan}` adıyla gelir; fiyatlar "12,90" gibi euro metnidir.
 */
import { parseEuro } from "@avrupadasat/core/catalog";

const optStr = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").trim();
  return t ? t : undefined;
};
const optInt = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").trim();
  if (!t) return undefined;
  const n = Number.parseInt(t, 10);
  return Number.isFinite(n) ? n : Number.NaN;
};

export function productFromForm(fd: FormData) {
  const count = Math.min(50, Math.max(0, Number(fd.get("variantCount") ?? 0) || 0));
  const variants = [];
  for (let i = 0; i < count; i++) {
    const g = (k: string) => fd.get(`v${i}_${k}`);
    if (!optStr(g("vendorSku")) && !optStr(g("wholesale"))) continue; // boş satır
    variants.push({
      vendorSku: String(g("vendorSku") ?? "").trim(),
      optionLabel: optStr(g("optionLabel")),
      ean: optStr(g("ean")),
      wholesaleCents: parseEuro(String(g("wholesale") ?? "")) ?? 0,
      rrpCents: parseEuro(String(g("rrp") ?? "")) ?? 0,
      moq: optInt(g("moq")) ?? 1,
      stock: optInt(g("stock")) ?? -1,
      weightGrams: optInt(g("weightGrams")) ?? 0,
      lengthMm: optInt(g("lengthMm")),
      widthMm: optInt(g("widthMm")),
      heightMm: optInt(g("heightMm")),
    });
  }
  return {
    title: String(fd.get("title") ?? ""),
    descriptionTr: String(fd.get("descriptionTr") ?? ""),
    category: String(fd.get("category") ?? ""),
    brand: optStr(fd.get("brand")),
    hsCode: optStr(fd.get("hsCode"))?.replace(/\D/g, ""),
    gpsrManufacturer: String(fd.get("gpsrManufacturer") ?? ""),
    gpsrResponsible: optStr(fd.get("gpsrResponsible")),
    shipFromTr: fd.get("shipFromTr") === "on",
    shipFromDe: fd.get("shipFromDe") === "on",
    handlingDays: optInt(fd.get("handlingDays")) ?? 2,
    variants,
  };
}

/** Alan hatalarını Türkçe, okunur etiketle döndürür ("variants.0.wholesaleCents" → "Varyant 1: Toptan fiyat") */
const FIELD_LABEL: Record<string, string> = {
  title: "Ürün adı",
  descriptionTr: "Açıklama (en az 20 karakter)",
  category: "Kategori",
  hsCode: "GTİP (6–10 rakam)",
  gpsrManufacturer: "Üretici bilgisi (GPSR)",
  shipFromTr: "Gönderim yeri",
  handlingDays: "Hazırlık süresi",
  variants: "Varyantlar (en az bir)",
  vendorSku: "SKU",
  ean: "EAN (8, 12, 13 veya 14 rakam)",
  wholesaleCents: "Toptan fiyat",
  rrpCents: "Önerilen satış fiyatı",
  moq: "Minimum adet",
  stock: "Stok",
  weightGrams: "Ağırlık (gr)",
  lengthMm: "Uzunluk",
  widthMm: "Genişlik",
  heightMm: "Yükseklik",
};
export function describeFieldErrors(fe: Record<string, string> | undefined): string[] {
  if (!fe) return [];
  return Object.entries(fe).map(([path, msg]) => {
    const parts = path.split(".");
    if (parts[0] === "variants" && parts.length >= 3)
      return `Varyant ${Number(parts[1]) + 1} · ${FIELD_LABEL[parts[2]!] ?? parts[2]}: ${msg}`;
    return `${FIELD_LABEL[parts[0]!] ?? parts[0]}: ${msg}`;
  });
}

const euro = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** Kayıtlı ürünü forma doldurulacak değerlere çevirir */
export function toFormValues(p: {
  title: string;
  descriptionTr: string;
  category: string;
  brand: string | null;
  hsCode: string | null;
  gpsrManufacturer: string;
  gpsrResponsible: string | null;
  shipFromTr: boolean;
  shipFromDe: boolean;
  handlingDays: number;
  variants: {
    vendorSku: string;
    optionLabel: string | null;
    ean: string | null;
    wholesaleCents: number;
    rrpCents: number;
    moq: number;
    stock: number;
    weightGrams: number;
  }[];
}) {
  return {
    title: p.title,
    descriptionTr: p.descriptionTr,
    category: p.category,
    brand: p.brand ?? "",
    hsCode: p.hsCode ?? "",
    gpsrManufacturer: p.gpsrManufacturer,
    gpsrResponsible: p.gpsrResponsible ?? "",
    shipFromTr: p.shipFromTr,
    shipFromDe: p.shipFromDe,
    handlingDays: p.handlingDays,
    variants: p.variants.map((v) => ({
      vendorSku: v.vendorSku,
      optionLabel: v.optionLabel ?? "",
      ean: v.ean ?? "",
      wholesale: euro(v.wholesaleCents),
      rrp: euro(v.rrpCents),
      moq: v.moq,
      stock: v.stock,
      weightGrams: v.weightGrams as number | "",
    })),
  };
}
