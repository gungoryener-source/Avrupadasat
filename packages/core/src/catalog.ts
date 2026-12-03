/**
 * Dropship kataloğu (D1) — tek kaynak: tedarikçi başvurusu, ürün ve varyant doğrulaması,
 * CSV toplu yükleme biçimi, durum adları, fiyat yardımcıları.
 */
import { z } from "zod";
import { productCategories } from "./categories";

/** Almanya'da tüketici satışında genel KDV oranı (%); perakende fiyatlar KDV dahil tutulur */
export const DE_VAT_PCT = 19;

export const VENDOR_STATUS_LABEL = {
  APPLIED: "Başvuru",
  APPROVED: "Onaylı",
  SUSPENDED: "Askıda",
  REJECTED: "Reddedildi",
} as const;

export const CATALOG_STATUS_LABEL = {
  DRAFT: "Taslak",
  PENDING: "Onay bekliyor",
  APPROVED: "Yayında",
  REJECTED: "Düzeltme istendi",
  ARCHIVED: "Arşiv",
} as const;

const phone = z.string().trim().min(7).max(30);

export const vendorApplication = z.object({
  name: z.string().trim().min(2).max(120),
  legalName: z.string().trim().min(2).max(200),
  taxId: z.string().trim().max(30).optional(),
  contactName: z.string().trim().min(3).max(120),
  email: z.email().max(254),
  phone,
  city: z.string().trim().min(2).max(80),
  website: z.url().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  consentKvkk: z.literal(true),
  consentTerms: z.literal(true),
});
export type VendorApplication = z.infer<typeof vendorApplication>;

const cents = z.number().int().min(1).max(10_000_000);

export const variantInput = z.object({
  vendorSku: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/, "SKU yalnız harf, rakam, nokta, tire içerebilir"),
  optionLabel: z.string().trim().max(120).optional(),
  ean: z
    .string()
    .trim()
    .regex(/^(\d{8}|\d{12,14})$/)
    .optional(),
  wholesaleCents: cents,
  rrpCents: cents,
  moq: z.number().int().min(1).max(10_000).default(1),
  stock: z.number().int().min(0).max(1_000_000),
  weightGrams: z.number().int().min(1).max(100_000),
  lengthMm: z.number().int().min(1).max(5000).optional(),
  widthMm: z.number().int().min(1).max(5000).optional(),
  heightMm: z.number().int().min(1).max(5000).optional(),
});
export type VariantInput = z.infer<typeof variantInput>;

export const productInput = z
  .object({
    title: z.string().trim().min(3).max(150),
    descriptionTr: z.string().trim().min(20).max(5000),
    category: z.enum(productCategories),
    brand: z.string().trim().max(80).optional(),
    hsCode: z
      .string()
      .trim()
      .regex(/^\d{6,10}$/)
      .optional(),
    gpsrManufacturer: z.string().trim().min(5).max(300),
    gpsrResponsible: z.string().trim().max(300).optional(),
    shipFromTr: z.boolean(),
    shipFromDe: z.boolean(),
    handlingDays: z.number().int().min(1).max(30),
    variants: z.array(variantInput).min(1).max(50),
  })
  .superRefine((p, ctx) => {
    if (!p.shipFromTr && !p.shipFromDe)
      ctx.addIssue({
        code: "custom",
        path: ["shipFromTr"],
        message: "En az bir gönderim yeri seçin",
      });
    const skus = new Set<string>();
    p.variants.forEach((v, i) => {
      if (skus.has(v.vendorSku.toLowerCase()))
        ctx.addIssue({
          code: "custom",
          path: ["variants", i, "vendorSku"],
          message: "SKU tekrar ediyor",
        });
      skus.add(v.vendorSku.toLowerCase());
      // Toptan fiyat (net) perakendenin net karşılığından düşük olmalı; yoksa satıcıya marj kalmaz
      if (v.wholesaleCents >= netOf(v.rrpCents))
        ctx.addIssue({
          code: "custom",
          path: ["variants", i, "wholesaleCents"],
          message: "Toptan fiyat, önerilen satış fiyatının KDV'siz tutarından düşük olmalı",
        });
    });
  });
export type ProductInput = z.infer<typeof productInput>;

/** KDV dahil tutarın net karşılığı */
export function netOf(grossCents: number, vatPct = DE_VAT_PCT): number {
  return Math.round((grossCents * 100) / (100 + vatPct));
}
export function grossOf(netCents: number, vatPct = DE_VAT_PCT): number {
  return Math.round((netCents * (100 + vatPct)) / 100);
}

/** "12,90" / "12.90" / "1.299,00" → cent; geçersizse null */
export function parseEuro(v: string): number | null {
  const t = v.trim().replace(/\s|€/g, "");
  if (!t) return null;
  const norm = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  const n = Number(norm);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/** CSV toplu yükleme sütunları (başlık satırı zorunlu, sıra serbest) */
export const CATALOG_CSV_COLUMNS = [
  "urun_kodu",
  "baslik",
  "kategori",
  "aciklama",
  "marka",
  "gtip",
  "uretici_gpsr",
  "ab_sorumlu_gpsr",
  "turkiyeden_gonderim",
  "almanya_deposundan",
  "hazirlik_gunu",
  "sku",
  "secenek",
  "ean",
  "toptan_fiyat_eur",
  "satis_fiyati_eur",
  "min_adet",
  "stok",
  "agirlik_gr",
] as const;

export interface CsvProduct {
  key: string;
  input: ProductInput;
}
export interface CsvError {
  row: number;
  message: string;
}

const yes = (v: string | undefined) => /^(1|evet|e|true|x|yes)$/i.test((v ?? "").trim());
const int = (v: string | undefined) => {
  const n = Number.parseInt((v ?? "").trim(), 10);
  return Number.isFinite(n) ? n : undefined;
};
const opt = (v: string | undefined) => (v?.trim() ? v.trim() : undefined);

/**
 * CSV satırlarını ürünlere çevirir: aynı "urun_kodu" satırları tek ürünün varyantlarıdır,
 * ürün alanları ilk satırdan okunur. Hatalı ürün atlanır ve satır numarasıyla raporlanır.
 */
export function parseCatalogCsv(rows: string[][]): { products: CsvProduct[]; errors: CsvError[] } {
  const errors: CsvError[] = [];
  if (rows.length < 2)
    return { products: [], errors: [{ row: 1, message: "Başlık ve en az bir satır gerekli" }] };
  const head = rows[0]!.map((h) =>
    h
      .trim()
      .toLowerCase()
      .replace(/^\uFEFF/, ""),
  );
  const missing = [
    "urun_kodu",
    "baslik",
    "sku",
    "toptan_fiyat_eur",
    "satis_fiyati_eur",
    "stok",
  ].filter((c) => !head.includes(c));
  if (missing.length)
    return { products: [], errors: [{ row: 1, message: `Eksik sütun: ${missing.join(", ")}` }] };
  const col = (r: string[], c: string) => r[head.indexOf(c)];
  const groups = new Map<string, { first: number; rows: string[][] }>();
  rows.slice(1).forEach((r, i) => {
    if (r.every((c) => !c.trim())) return;
    const key = (col(r, "urun_kodu") ?? "").trim();
    if (!key) return void errors.push({ row: i + 2, message: "urun_kodu boş" });
    const g = groups.get(key) ?? { first: i + 2, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  });
  const products: CsvProduct[] = [];
  for (const [key, g] of groups) {
    const f = g.rows[0]!;
    const candidate = {
      title: col(f, "baslik") ?? "",
      descriptionTr: col(f, "aciklama") ?? "",
      category: (col(f, "kategori") ?? "").trim().toLowerCase(),
      brand: opt(col(f, "marka")),
      hsCode: opt(col(f, "gtip"))?.replace(/\D/g, ""),
      gpsrManufacturer: col(f, "uretici_gpsr") ?? "",
      gpsrResponsible: opt(col(f, "ab_sorumlu_gpsr")),
      shipFromTr: head.includes("turkiyeden_gonderim") ? yes(col(f, "turkiyeden_gonderim")) : true,
      shipFromDe: yes(col(f, "almanya_deposundan")),
      handlingDays: int(col(f, "hazirlik_gunu")) ?? 2,
      variants: g.rows.map((r) => ({
        vendorSku: col(r, "sku") ?? "",
        optionLabel: opt(col(r, "secenek")),
        ean: opt(col(r, "ean")),
        wholesaleCents: parseEuro(col(r, "toptan_fiyat_eur") ?? "") ?? 0,
        rrpCents: parseEuro(col(r, "satis_fiyati_eur") ?? "") ?? 0,
        moq: int(col(r, "min_adet")) ?? 1,
        stock: int(col(r, "stok")) ?? -1,
        weightGrams: int(col(r, "agirlik_gr")) ?? 0,
      })),
    };
    const p = productInput.safeParse(candidate);
    if (!p.success) {
      const i = p.error.issues[0]!;
      errors.push({ row: g.first, message: `${key}: ${i.path.join(".")} — ${i.message}` });
      continue;
    }
    products.push({ key, input: p.data });
  }
  return { products, errors };
}

/** Yayın için eksikler (ekip onayından önce gösterilir) */
export function publishProblems(p: {
  images: unknown;
  variants: { ean: string | null }[];
  hsCode: string | null;
  gpsrResponsible: string | null;
}): string[] {
  const out: string[] = [];
  if (!Array.isArray(p.images) || p.images.length === 0) out.push("En az bir görsel");
  if (p.variants.some((v) => !v.ean)) out.push("Tüm varyantlarda EAN (pazaryerleri için)");
  if (!p.hsCode) out.push("GTİP kodu (gümrük)");
  if (!p.gpsrResponsible) out.push("GPSR AB sorumlu kişi (AB'de satış için zorunlu)");
  return out;
}

/* ——— D2: satıcı fiyat kuralı ve kâr hesabı ——— */

export interface PriceRule {
  /** Toptan (net) üzerine yüzde marj */
  markupPct: number | null;
  /** Toptan (net) üzerine sabit marj, cent */
  markupFixedCents: number | null;
  /** KDV dahil fiyatı ,99 ile bitir (yukarı yuvarlar) */
  round99: boolean;
}

export const DEFAULT_PRICE_RULE: PriceRule = { markupPct: 60, markupFixedCents: 0, round99: true };

/** ,99 ile biten, verilen tutardan küçük olmayan en yakın fiyat (1990 → 1999, 2000 → 2099) */
export function roundTo99(cents: number): number {
  return Math.ceil((cents + 1) / 100) * 100 - 1;
}

/** Toptan fiyat + kural → KDV dahil satış fiyatı (cent) */
export function sellPriceCents(
  wholesaleCents: number,
  rule: PriceRule,
  vatPct = DE_VAT_PCT,
): number {
  const net =
    wholesaleCents * (1 + Math.max(0, rule.markupPct ?? 0) / 100) +
    Math.max(0, rule.markupFixedCents ?? 0);
  const gross = grossOf(Math.round(net), vatPct);
  return rule.round99 ? roundTo99(gross) : gross;
}

export interface ProfitInput {
  sellGrossCents: number;
  wholesaleCents: number;
  /** Pazaryeri komisyonu (% , KDV dahil satış fiyatı üzerinden) */
  feePct: number;
  /** Satıcının üstlendiği gönderim maliyeti (net, cent) */
  shippingCents: number;
  vatPct?: number;
}

/**
 * Birim kâr (tahmini): satışın KDV'siz tutarı − komisyon − toptan − gönderim.
 * Komisyonun KDV'si ve ödeme ücretleri dahil değildir (TODO(verify): vergi danışmanı).
 */
export function unitProfit(i: ProfitInput) {
  const net = netOf(i.sellGrossCents, i.vatPct ?? DE_VAT_PCT);
  const fee = Math.round((i.sellGrossCents * i.feePct) / 100);
  const profit = net - fee - i.wholesaleCents - i.shippingCents;
  return {
    netCents: net,
    feeCents: fee,
    profitCents: profit,
    marginPct: net > 0 ? Math.round((profit * 1000) / net) / 10 : 0,
  };
}

/** Pazaryeri komisyonu varsayılanları (yaklaşık; kategoriye göre değişir) — TODO(verify) güncel tarifeler */
export const CHANNEL_FEE_PCT = { AMAZON: 15, EBAY: 11, WEBSHOP: 3 } as const;

/* ——— D3: gönderim yeri, süre ve maliyet tahmini ——— */

export type ShipRoute = "TR" | "DE";

/**
 * Siparişin yolu: tüm satırlar Almanya stoğundan karşılanabiliyorsa DE (hızlı), değilse
 * Türkiye'den gönderim mümkünse TR; ikisi de yoksa DE stoğu kısmen yetse de TR'ye düşer
 * (tedarikçi kalan stoğu Türkiye'den tamamlar).
 */
export function chooseRoute(
  lines: {
    quantity: number;
    shipFromTr: boolean;
    shipFromDe: boolean;
    stock: number;
    stockDe: number;
  }[],
): ShipRoute {
  if (lines.length && lines.every((l) => l.shipFromDe && l.stockDe >= l.quantity)) return "DE";
  return "TR";
}

/** Satıcıya gösterilen tahmini teslim süresi ve gönderim maliyeti (hazırlık süresi dahil) */
export function deliveryEstimate(
  route: ShipRoute,
  handlingDays: number,
  weightGrams: number,
  table: Record<
    ShipRoute,
    {
      minCents: number;
      maxCents: number;
      minDays: number;
      maxDays: number;
      extraPerKgCents: number;
    }
  >,
) {
  const t = table[route];
  const extraKg = Math.max(0, Math.ceil((weightGrams - 2000) / 1000));
  // Almanya deposundan gönderimde hazırlık depoda (1 iş günü); tedarikçinin süresi geçerli değil
  const prep = route === "DE" ? 1 : handlingDays;
  return {
    minDays: prep + t.minDays,
    maxDays: prep + t.maxDays,
    minCents: t.minCents + extraKg * t.extraPerKgCents,
    maxCents: t.maxCents + extraKg * t.extraPerKgCents,
  };
}
