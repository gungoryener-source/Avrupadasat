/**
 * Parti (lot) ve son kullanma tarihi (SKT) kuralları — tek kaynak.
 * Stok toplamı StockItem.quantity'de durur; dağılım StockLot satırlarındadır (toplamları eşittir).
 * Çıkışlar FEFO ile yapılır: önce SKT'si en yakın parti, SKT'siz partiler en sona.
 */
import type { ProductCategory } from "./categories";

/**
 * Parti no ve SKT'nin mal kabulde zorunlu olduğu kategoriler.
 * TODO(verify): kozmetikte "minimum dayanıklılık tarihi" yalnız 30 aydan kısa raf ömürlü ürünlerde
 * zorunludur (Kozmetik Yönetmeliği 1223/2009 m.19); 30 aydan uzunlarda açıldıktan sonra kullanım
 * süresi (PAO) yeterli olabilir. Şimdilik kategorinin tümü için zorunlu tutuluyor.
 */
export const LOT_REQUIRED_CATEGORIES: readonly ProductCategory[] = ["gida", "kozmetik"];

export function lotRequired(category: string | null | undefined): boolean {
  return !!category && (LOT_REQUIRED_CATEGORIES as readonly string[]).includes(category);
}

/** SKT'ye bu kadar gün veya daha az kaldıysa "yaklaşıyor" sayılır */
export const EXPIRY_SOON_DAYS = 90;

export type ExpiryStatus = "expired" | "soon" | "ok" | "none";

const DAY = 86_400_000;

/** Tarihin UTC gün başlangıcı (SKT gün hassasiyetindedir) */
function dayStart(d: Date) {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function expiryStatus(expiresAt: Date | null | undefined, now = new Date()): ExpiryStatus {
  if (!expiresAt) return "none";
  const days = Math.round((dayStart(expiresAt) - dayStart(now)) / DAY);
  if (days < 0) return "expired";
  if (days <= EXPIRY_SOON_DAYS) return "soon";
  return "ok";
}

export const EXPIRY_LABEL: Record<ExpiryStatus, string> = {
  expired: "SKT geçti",
  soon: "SKT yaklaşıyor",
  ok: "",
  none: "",
};

/**
 * SKT girişi: GG.AA.YYYY, YYYY-AA-GG veya AA/YYYY (ayın son günü).
 * Boş → null; geçersiz → undefined.
 */
export function parseExpiry(raw: string | null | undefined): Date | null | undefined {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let y: number, m: number, d: number;
  let r = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  if (r) {
    d = +r[1]!;
    m = +r[2]!;
    y = +r[3]!;
  } else if ((r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) {
    y = +r[1]!;
    m = +r[2]!;
    d = +r[3]!;
  } else if ((r = /^(\d{1,2})[/.](\d{4})$/.exec(s))) {
    m = +r[1]!;
    y = +r[2]!;
    d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  } else return undefined;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return undefined;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return undefined;
  return dt;
}

/** GG.AA.YYYY */
export function formatExpiry(d: Date | null | undefined): string {
  if (!d) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/** Parti no: harf, rakam ve - / . (en çok 40) */
export function normalizeLotNo(raw: string | null | undefined): string | null | undefined {
  const s = (raw ?? "").trim().toUpperCase();
  if (!s) return null;
  return /^[A-Z0-9][A-Z0-9 ./-]{0,39}$/.test(s) ? s : undefined;
}

export type LotLike = {
  id: string;
  quantity: number;
  expiresAt: Date | null;
  createdAt: Date;
};

/** FEFO sırası: SKT artan (SKT'siz en sonda), eşitlikte önce gelen parti */
export function fefoSort<T extends LotLike>(lots: T[]): T[] {
  return [...lots].sort((a, b) => {
    const ea = a.expiresAt?.getTime() ?? Infinity;
    const eb = b.expiresAt?.getTime() ?? Infinity;
    if (ea !== eb) return ea - eb;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

/**
 * FEFO dağıtımı: `qty` adet hangi partilerden alınır.
 * SKT'si geçmiş partiler varsayılan olarak atlanır (satılamaz); `includeExpired` ile dahil edilir.
 */
export function fefoAllocate<T extends LotLike>(
  lots: T[],
  qty: number,
  opts: { now?: Date; includeExpired?: boolean } = {},
): { allocations: { lot: T; qty: number }[]; shortage: number } {
  const now = opts.now ?? new Date();
  let left = qty;
  const allocations: { lot: T; qty: number }[] = [];
  for (const lot of fefoSort(lots)) {
    if (left <= 0) break;
    if (lot.quantity <= 0) continue;
    if (!opts.includeExpired && expiryStatus(lot.expiresAt, now) === "expired") continue;
    const take = Math.min(lot.quantity, left);
    allocations.push({ lot, qty: take });
    left -= take;
  }
  return { allocations, shortage: left };
}

/** "Yaklaşıyor" sınırı: bugünden EXPIRY_SOON_DAYS gün sonrası (sorgularda üst sınır) */
export function expirySoonLimit(now = new Date()): Date {
  return new Date(now.getTime() + EXPIRY_SOON_DAYS * DAY);
}
