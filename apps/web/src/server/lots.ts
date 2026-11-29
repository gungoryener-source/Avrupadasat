/**
 * Parti defteri — StockLot'a yazan tek yer. Her fonksiyon çağıranın işlem (tx) içinde çalışır;
 * StockItem.quantity toplamını çağıran günceller, burada yalnız dağılım tutulur.
 */
import { fefoAllocate, fefoSort, formatExpiry } from "@avrupadasat/core/lots";
import type { Prisma } from "@avrupadasat/db";

type Tx = Prisma.TransactionClient;

export type LotRef = { lotId: string; lotNo: string | null; expiresAt: string | null; qty: number };

function sameDay(a: Date | null, b: Date | null) {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}

/** Stok girişi: aynı parti/SKT/raf varsa üzerine eklenir, yoksa yeni parti açılır */
export async function addToLots(
  tx: Tx,
  tenantId: string,
  sku: string,
  qty: number,
  o: {
    lotNo?: string | null;
    expiresAt?: Date | null;
    location?: string | null;
    refId?: string | null;
  } = {},
): Promise<string | null> {
  if (qty <= 0) return null;
  const lotNo = o.lotNo ?? null;
  const expiresAt = o.expiresAt ?? null;
  const location = o.location ?? null;
  const same = (await tx.stockLot.findMany({ where: { tenantId, sku, lotNo, location } })).find(
    (l) => sameDay(l.expiresAt, expiresAt),
  );
  if (same) {
    await tx.stockLot.update({ where: { id: same.id }, data: { quantity: { increment: qty } } });
    return same.id;
  }
  const lot = await tx.stockLot.create({
    data: { tenantId, sku, lotNo, expiresAt, location, quantity: qty, refId: o.refId ?? null },
  });
  return lot.id;
}

/**
 * Stok çıkışı FEFO ile. SKT'si geçmiş partiler sipariş çıkışında atlanır (`includeExpired`
 * yalnız düzeltme/imha için). Partilerde yetmeyen kısım (eski tutarsızlık) `shortage` döner;
 * toplam StockItem'da zaten düşüldüğünden işlem durdurulmaz.
 */
export async function takeFromLots(
  tx: Tx,
  tenantId: string,
  sku: string,
  qty: number,
  opts: { includeExpired?: boolean } = {},
): Promise<{ taken: LotRef[]; shortage: number; expiredUsed: number }> {
  if (qty <= 0) return { taken: [], shortage: 0, expiredUsed: 0 };
  const lots = await tx.stockLot.findMany({ where: { tenantId, sku, quantity: { gt: 0 } } });
  const first = fefoAllocate(lots, qty, opts);
  let { allocations, shortage } = first;
  // Satılabilir parti yetmezse toplam ile dağılım ayrışmasın diye SKT'si geçmişlerden tamamlanır;
  // çağıran bunu `expiredUsed` ile görür ve uyarır (toplama listesi 4c'de bunu engeller).
  let expiredUsed = 0;
  if (shortage > 0 && !opts.includeExpired) {
    const used = new Map(allocations.map((a) => [a.lot.id, a.qty]));
    const rest = lots.map((l) => ({ ...l, quantity: l.quantity - (used.get(l.id) ?? 0) }));
    const second = fefoAllocate(rest, shortage, { includeExpired: true });
    expiredUsed = shortage - second.shortage;
    shortage = second.shortage;
    allocations = [...allocations, ...second.allocations];
  }
  // Aynı partiden iki kez alınabilir (ikinci tur): birleştir
  const merged = new Map<string, { lot: (typeof lots)[number]; qty: number }>();
  for (const a of allocations) {
    const m = merged.get(a.lot.id);
    if (m) m.qty += a.qty;
    else merged.set(a.lot.id, { lot: lots.find((l) => l.id === a.lot.id)!, qty: a.qty });
  }
  allocations = [...merged.values()];
  for (const a of allocations) await consume(tx, a.lot.id, a.lot.quantity, a.qty);
  return {
    taken: allocations.map((a) => ({
      lotId: a.lot.id,
      lotNo: a.lot.lotNo,
      expiresAt: a.lot.expiresAt?.toISOString().slice(0, 10) ?? null,
      qty: a.qty,
    })),
    shortage,
    expiredUsed,
  };
}

/** Belirli partiden çıkış (düzeltme, sayım) */
export async function takeFromLot(
  tx: Tx,
  tenantId: string,
  lotId: string,
  qty: number,
): Promise<{ ok: true; lotNo: string | null } | { ok: false; error: string }> {
  const lot = await tx.stockLot.findFirst({ where: { id: lotId, tenantId } });
  if (!lot) return { ok: false, error: "Parti bulunamadı" };
  if (lot.quantity < qty) return { ok: false, error: `Partide yalnız ${lot.quantity} adet var` };
  await consume(tx, lot.id, lot.quantity, qty);
  return { ok: true, lotNo: lot.lotNo };
}

async function consume(tx: Tx, id: string, have: number, take: number) {
  // Boşalan parti silinir: liste kısa kalır, izlenebilirlik hareket ve sipariş satırında durur
  if (have - take <= 0) await tx.stockLot.delete({ where: { id } });
  else await tx.stockLot.update({ where: { id }, data: { quantity: { decrement: take } } });
}

/** Raf değişikliği: ürünün eski raftaki (ve rafsız) partileri yeni rafa taşınır */
export async function moveLots(
  tx: Tx,
  tenantId: string,
  sku: string,
  from: string | null,
  to: string | null,
) {
  await tx.stockLot.updateMany({
    where: { tenantId, sku, OR: [{ location: from }, { location: null }] },
    data: { location: to },
  });
}

/** Ürünün partileri FEFO sırasıyla (panel ve ekip görünümü) */
export async function lotsFor(db: { stockLot: Tx["stockLot"] }, tenantId: string, sku: string) {
  return fefoSort(await db.stockLot.findMany({ where: { tenantId, sku, quantity: { gt: 0 } } }));
}

/** Hareket notu için kısa parti metni: "L123 (SKT 01.05.2027) ×3" */
export function lotNote(refs: LotRef[]): string | null {
  const parts = refs
    .filter((r) => r.lotNo || r.expiresAt)
    .map(
      (r) =>
        `${r.lotNo ?? "partisiz"}${r.expiresAt ? ` (SKT ${formatExpiry(new Date(r.expiresAt))})` : ""} ×${r.qty}`,
    );
  return parts.length ? parts.join(", ") : null;
}
