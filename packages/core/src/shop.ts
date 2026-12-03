/**
 * D4 — /shop (Almanca B2C mağaza) kuralları: açık/kapalı bayrağı, sepet tutarları (PAngV:
 * fiyatlar KDV dahil), kargo, ödeme formu. Satıcı (Verkäufer) platformun kendisidir; bu yüzden
 * mağaza hukuki onaydan önce kapalıdır (STORE_ENABLED, demoda açık).
 */
import { z } from "zod";
import { DE_VAT_PCT, netOf } from "./catalog";
import { isDemo } from "./demo";
import { shopShipping } from "./pricing";

export function storeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.STORE_ENABLED === "1") return true;
  if (env.STORE_ENABLED === "0") return false;
  return isDemo();
}

/** Mağazaya alınamayan kategoriler: ek bilgi/kayıt yükümlülüğü (LMIV, kozmetik, ElektroG) */
// TODO(verify): hukuk — bu kategoriler için gerekli bilgi ve kayıtlar tamamlanınca açılabilir
export const SHOP_BLOCKED_CATEGORIES = ["gida", "kozmetik", "elektronik"] as const;

/** Mağazada yayın için eksikler (ekip açarken gösterilir) */
export function shopProblems(p: {
  status: string;
  category: string;
  titleDe: string | null;
  descriptionDe: string | null;
  gpsrResponsible: string | null;
  images: unknown;
}): string[] {
  const out: string[] = [];
  if (p.status !== "APPROVED") out.push("Ürün katalogda yayında değil");
  if ((SHOP_BLOCKED_CATEGORIES as readonly string[]).includes(p.category))
    out.push("Bu kategori mağazada henüz satılamaz (ek yasal bilgi gerekli)");
  if (!p.titleDe || !p.descriptionDe) out.push("Almanca başlık ve açıklama");
  if (!p.gpsrResponsible) out.push("GPSR AB sorumlu kişi");
  if (!Array.isArray(p.images) || p.images.length === 0) out.push("Görsel");
  return out;
}

export interface CartLine {
  variantId: string;
  quantity: number;
}

export const MAX_CART_LINES = 20;
export const MAX_LINE_QTY = 10;

/** Çerezdeki sepeti doğrular ve sadeleştirir (bilinmeyen/bozuk satırlar atılır) */
export function parseCart(raw: string | undefined): CartLine[] {
  if (!raw) return [];
  try {
    const j = JSON.parse(raw) as unknown;
    if (!Array.isArray(j)) return [];
    const out = new Map<string, number>();
    for (const x of j.slice(0, MAX_CART_LINES)) {
      if (!x || typeof x !== "object") continue;
      const { v, q } = x as { v?: unknown; q?: unknown };
      if (typeof v !== "string" || !/^[a-z0-9]{8,40}$/i.test(v)) continue;
      const n = Math.min(MAX_LINE_QTY, Math.max(1, Math.floor(Number(q) || 0)));
      out.set(v, Math.min(MAX_LINE_QTY, (out.get(v) ?? 0) + n));
    }
    return [...out].map(([variantId, quantity]) => ({ variantId, quantity }));
  } catch {
    return [];
  }
}

export function serializeCart(lines: CartLine[]): string {
  return JSON.stringify(
    lines.slice(0, MAX_CART_LINES).map((l) => ({ v: l.variantId, q: l.quantity })),
  );
}

export interface PricedLine {
  variantId: string;
  sku: string;
  title: string;
  quantity: number;
  /** Birim fiyat, KDV dahil */
  unitCents: number;
}

/** Sepet tutarları: ara toplam, kargo (eşik üstü ücretsiz), toplam ve içindeki KDV */
export function cartTotals(lines: PricedLine[], vatPct = DE_VAT_PCT) {
  const subtotal = lines.reduce((a, l) => a + l.unitCents * l.quantity, 0);
  const shipping =
    subtotal === 0 || subtotal >= shopShipping.freeFromCents ? 0 : shopShipping.flatCents;
  const total = subtotal + shipping;
  return {
    subtotalCents: subtotal,
    shippingCents: shipping,
    totalCents: total,
    vatCents: total - netOf(total, vatPct),
  };
}

export const checkoutInput = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.email().max(254),
  phone: z.string().trim().max(30).optional(),
  street: z.string().trim().min(3).max(120),
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "PLZ: 5 Ziffern"),
  city: z.string().trim().min(2).max(80),
  country: z.enum(shopShipping.countries),
  acceptTerms: z.literal(true),
});
export type CheckoutInput = z.infer<typeof checkoutInput>;

/** Alıcıya gösterilen hata metinleri (Almanca) */
export const CHECKOUT_ERRORS: Record<string, string> = {
  firstName: "Bitte Vornamen angeben",
  lastName: "Bitte Nachnamen angeben",
  email: "Bitte gültige E-Mail-Adresse angeben",
  street: "Bitte Straße und Hausnummer angeben",
  zip: "Bitte gültige Postleitzahl (5 Ziffern) angeben",
  city: "Bitte Ort angeben",
  country: "Wir liefern derzeit nur nach Deutschland",
  acceptTerms: "Bitte bestätigen Sie die AGB und die Widerrufsbelehrung",
};

export const SHOP_STATUS_DE = {
  PENDING_PAYMENT: "Zahlung ausstehend",
  PAID: "Bezahlt – in Bearbeitung",
  SHIPPED: "Versandt",
  CANCELED: "Storniert",
} as const;

/** Lieferzeit (Werktage) — Lager DE oder Direktversand TR; TODO(verify) mit Versanddienstleister */
export function deliveryTextDe(fromDe: boolean, handlingDays: number) {
  return fromDe
    ? "Lieferzeit: 2–4 Werktage"
    : `Lieferzeit: ${handlingDays + 4}–${handlingDays + 8} Werktage (Versand aus der Türkei)`;
}

export const euroDe = (cents: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);

export const CATEGORY_LABEL_DE: Record<string, string> = {
  tekstil: "Textilien & Heimtextilien",
  mobilya: "Möbel",
  "ev-mutfak": "Haushalt & Küche",
  diger: "Sonstiges",
};
