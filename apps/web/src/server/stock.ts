/**
 * Depo ve stok derinliği: hareket geçmişi, elle düzeltme, raf konumu, ürün görseli,
 * yoldaki (gelen) ve ayrılmış (giden) miktarlar. Her değişiklik StockMovement + denetim kaydı bırakır.
 */
import { fefoSort, lotRequired, normalizeLotNo, parseExpiry } from "@avrupadasat/core/lots";
import { normalizeProduct, type ProductValues } from "@avrupadasat/core/product";
import { z } from "zod";
import { can, canAccessTenant, type Actor } from "@avrupadasat/core/roles";
import { forTenant } from "@avrupadasat/db";
import { audit } from "./audit";
import { db } from "./db";
import { detectType, scanBuffer } from "./files";
import { addToLots, moveLots, takeFromLot, takeFromLots } from "./lots";
import { getObject, putObject } from "./storage";

export const MOVEMENT_LABEL: Record<string, string> = {
  RECEIVE: "Mal kabul",
  ORDER: "Sipariş çıkışı",
  RETURN: "İade girişi",
  ADJUST: "Sayım / düzeltme",
  DAMAGE: "Hasar",
  MOVE: "Raf değişikliği",
};

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

type R = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Ürün listesi + yoldaki miktar (depoya henüz kabul edilmemiş sevkiyatlar) */
export async function listStock(
  tenantId: string,
  f: { q?: string; low?: boolean; page?: number; pageSize?: number } = {},
) {
  const t = forTenant(db(), tenantId);
  const pageSize = f.pageSize ?? 50;
  const page = Math.max(1, f.page ?? 1);
  const where = f.q
    ? {
        OR: [
          { sku: { contains: f.q, mode: "insensitive" as const } },
          { name: { contains: f.q, mode: "insensitive" as const } },
          { location: { contains: f.q, mode: "insensitive" as const } },
          { labelCode: { equals: f.q.trim().toUpperCase() } },
        ],
      }
    : {};
  const all = await t.stockItem.findMany({ where, orderBy: { sku: "asc" } });
  const incoming = await incomingBySku(tenantId);
  const lots = await lotsBySku(tenantId);
  let items = all.map((s) => ({
    ...s,
    available: s.quantity - s.reserved,
    incoming: incoming.get(s.sku) ?? 0,
    low: s.lowStockAt != null && s.quantity - s.reserved <= s.lowStockAt,
    lots: lots.get(s.sku) ?? [],
  }));
  if (f.low) items = items.filter((i) => i.low);
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pageSize,
    totals: {
      skus: all.length,
      units: all.reduce((a, s) => a + s.quantity, 0),
      reserved: all.reduce((a, s) => a + s.reserved, 0),
      incoming: [...incoming.values()].reduce((a, n) => a + n, 0),
      low: items.filter((i) => i.low).length,
    },
  };
}

export type LotView = {
  id: string;
  lotNo: string | null;
  expiresAt: Date | null;
  location: string | null;
  quantity: number;
};

/** Firmanın tüm partileri, SKU bazında FEFO sırasıyla */
export async function lotsBySku(tenantId: string): Promise<Map<string, LotView[]>> {
  const rows = await forTenant(db(), tenantId).stockLot.findMany({
    where: { quantity: { gt: 0 } },
    select: {
      id: true,
      sku: true,
      lotNo: true,
      expiresAt: true,
      location: true,
      quantity: true,
      createdAt: true,
    },
  });
  const m = new Map<string, LotView[]>();
  for (const l of fefoSort(rows)) {
    const arr = m.get(l.sku) ?? [];
    arr.push({
      id: l.id,
      lotNo: l.lotNo,
      expiresAt: l.expiresAt,
      location: l.location,
      quantity: l.quantity,
    });
    m.set(l.sku, arr);
  }
  return m;
}

export async function incomingBySku(tenantId: string) {
  const lines = await db().asnLine.findMany({
    where: { tenantId, receivedQty: null, shipment: { stage: { not: "DEPO_KABUL" } } },
    select: { sku: true, quantity: true },
  });
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.sku, (m.get(l.sku) ?? 0) + l.quantity);
  return m;
}

export async function listMovements(
  tenantId: string,
  f: { sku?: string; reason?: string; page?: number; pageSize?: number } = {},
) {
  const t = forTenant(db(), tenantId);
  const pageSize = f.pageSize ?? 30;
  const page = Math.max(1, f.page ?? 1);
  const where = {
    ...(f.sku ? { sku: f.sku } : {}),
    ...(f.reason && f.reason in MOVEMENT_LABEL ? { reason: f.reason } : {}),
  };
  const [items, total] = await Promise.all([
    t.stockMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: pageSize,
      skip: (page - 1) * pageSize,
    }),
    t.stockMovement.count({ where }),
  ]);
  const ids = [...new Set(items.map((m) => m.actorUserId).filter(Boolean) as string[])];
  const users = ids.length
    ? await db().user.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, staffRole: true },
      })
    : [];
  const who = Object.fromEntries(
    users.map((u) => [u.id, u.staffRole ? `${u.name} (depo ekibi)` : u.name]),
  );
  return { items, total, page, pageSize, who };
}

const adjustInput = z.object({
  sku: z.string().trim().min(1).max(60),
  delta: z.coerce
    .number()
    .int("Tam sayı girin")
    .refine((n) => n !== 0, "Sıfırdan farklı olmalı")
    .refine((n) => Math.abs(n) <= 100_000, "Çok büyük"),
  note: z.string().trim().min(3, "Neden yazın (en az 3 karakter)").max(200),
  /** Çıkışta: belirli parti (boşsa FEFO). Girişte: yeni partinin no ve SKT'si */
  lotId: z.string().trim().max(40).optional(),
  lotNo: z.string().trim().max(40).optional(),
  expiresAt: z.string().trim().max(20).optional(),
});

/** Tek ürün giriş/çıkış düzeltmesi (yalnız depo yetkisi). Ayrılmış miktarın altına düşülemez. */
export async function adjustStock(
  actor: Actor,
  tenantId: string,
  input: unknown,
  ip?: string | null,
): Promise<R> {
  if (!can(actor.role, "stock.write") || actor.tenantId || !canAccessTenant(actor, tenantId))
    return { ok: false, error: "Yetki yok" };
  const p = adjustInput.safeParse(input);
  if (!p.success)
    return {
      ok: false,
      error: "Formu kontrol edin",
      fieldErrors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])),
    };
  const { sku, delta, note } = p.data;
  const lotNo = normalizeLotNo(p.data.lotNo);
  const expiresAt = parseExpiry(p.data.expiresAt);
  if (lotNo === undefined)
    return { ok: false, error: "Formu kontrol edin", fieldErrors: { lotNo: "Geçersiz parti no" } };
  if (expiresAt === undefined)
    return {
      ok: false,
      error: "Formu kontrol edin",
      fieldErrors: { expiresAt: "Tarih GG.AA.YYYY biçiminde olmalı" },
    };
  const err = await db().$transaction(async (tx) => {
    const item = await tx.stockItem.findUnique({ where: { tenantId_sku: { tenantId, sku } } });
    if (!item) return "Bilinmeyen SKU";
    if (item.quantity + delta < item.reserved)
      return `Stok ayrılmış miktarın (${item.reserved}) altına düşemez`;
    let usedLot: string | null = null;
    if (delta > 0) {
      if (lotRequired(item.category) && (!lotNo || !expiresAt))
        return "Bu üründe stok girişi için parti no ve SKT zorunlu";
      await addToLots(tx, tenantId, sku, delta, { lotNo, expiresAt, location: item.location });
      usedLot = lotNo;
    } else if (p.data.lotId) {
      const r = await takeFromLot(tx, tenantId, p.data.lotId, -delta);
      if (!r.ok) return r.error;
      usedLot = r.lotNo;
    } else {
      await takeFromLots(tx, tenantId, sku, -delta, { includeExpired: true });
    }
    await tx.stockItem.update({
      where: { id: item.id },
      data: { quantity: { increment: delta } },
    });
    await tx.stockMovement.create({
      data: {
        tenantId,
        sku,
        delta,
        reason: "ADJUST",
        note,
        lotNo: usedLot,
        actorUserId: actor.userId,
      },
    });
    await audit(
      {
        actorUserId: actor.userId,
        tenantId,
        action: "stock.adjusted",
        entity: "StockItem",
        entityId: item.id,
        meta: { delta },
        ip,
      },
      tx,
    );
    return null;
  });
  return err ? { ok: false, error: err } : { ok: true };
}

/** Raf/göz konumu (ör. A-03-2). Değişiklik hareket geçmişine "Raf değişikliği" olarak düşer. */
export async function setLocation(
  actor: Actor,
  tenantId: string,
  sku: string,
  location: string,
): Promise<R> {
  if (!can(actor.role, "stock.write") || actor.tenantId || !canAccessTenant(actor, tenantId))
    return { ok: false, error: "Yetki yok" };
  const loc = location.trim().toUpperCase();
  if (loc && !/^[A-Z0-9][A-Z0-9 ./-]{0,23}$/.test(loc))
    return { ok: false, error: "Konum harf, rakam ve - / . içerebilir (en çok 24 karakter)" };
  const t = forTenant(db(), tenantId);
  const item = await t.stockItem.findFirst({ where: { sku } });
  if (!item) return { ok: false, error: "Bilinmeyen SKU" };
  if ((item.location ?? "") === loc) return { ok: true };
  await db().$transaction(async (tx) => {
    await tx.stockItem.update({ where: { id: item.id }, data: { location: loc || null } });
    await moveLots(tx, tenantId, sku, item.location, loc || null);
    await tx.stockMovement.create({
      data: {
        tenantId,
        sku,
        delta: 0,
        reason: "MOVE",
        note: `Konum: ${item.location ?? "—"} → ${loc || "—"}`,
        actorUserId: actor.userId,
      },
    });
  });
  return { ok: true };
}

/** Ürün görseli: PNG/JPEG, en çok 3 MB; içerik türü dosya başlığından tespit edilir */
export async function setProductImage(
  actor: Actor,
  tenantId: string,
  sku: string,
  data: Buffer,
  ip?: string | null,
): Promise<R> {
  const allowed = actor.tenantId
    ? actor.tenantId === tenantId && can(actor.role, "catalog.write")
    : can(actor.role, "stock.write") && canAccessTenant(actor, tenantId);
  if (!allowed) return { ok: false, error: "Yetki yok" };
  if (data.length === 0) return { ok: false, error: "Görsel seçin" };
  if (data.length > MAX_IMAGE_BYTES) return { ok: false, error: "Görsel en çok 3 MB olabilir" };
  const type = detectType(data);
  if (!type || !type.mime.startsWith("image/"))
    return { ok: false, error: "Yalnız PNG veya JPG yüklenebilir" };
  const scan = await scanBuffer(data);
  if (scan === "infected") return { ok: false, error: "Dosya güvenlik taramasından geçmedi" };
  const t = forTenant(db(), tenantId);
  const item = await t.stockItem.findFirst({ where: { sku } });
  if (!item) return { ok: false, error: "Bilinmeyen SKU" };
  const key = await putObject(data);
  await t.stockItem.update({
    where: { id: item.id },
    data: { imageKey: key, imageType: type.mime },
  });
  await audit({
    actorUserId: actor.userId,
    tenantId,
    action: "stock.adjusted",
    entity: "StockItem",
    entityId: item.id,
    meta: { image: true },
    ip,
  });
  return { ok: true };
}

/** Görsel okuma — çağıran rota oturum ve kiracı erişimini zaten doğrulamış olmalı */
export async function readProductImage(tenantId: string, id: string) {
  const item = await forTenant(db(), tenantId).stockItem.findFirst({ where: { id } });
  if (!item?.imageKey || !item.imageType) return null;
  return { data: await getObject(item.imageKey), type: item.imageType };
}

/**
 * Ürün kartını günceller (GTİP, menşe, ağırlık, ölçü, maliyet, fiyat, GPSR, kategori).
 * Müşteri kendi firmasında (catalog.write), ekip atanmış/tüm firmalarda (stock.write).
 */
export async function updateProduct(
  actor: Actor,
  tenantId: string,
  id: string,
  input: ProductValues,
): Promise<R & { fieldErrors?: Record<string, string> }> {
  const allowed = actor.tenantId
    ? actor.tenantId === tenantId && can(actor.role, "catalog.write")
    : can(actor.role, "stock.write") && canAccessTenant(actor, tenantId);
  if (!allowed) return { ok: false, error: "Yetki yok" };
  const p = normalizeProduct(input);
  if (Object.keys(p.errors).length)
    return { ok: false, error: "Alanları kontrol edin", fieldErrors: p.errors };
  const t = forTenant(db(), tenantId);
  const item = await t.stockItem.findFirst({ where: { id }, select: { id: true, sku: true } });
  if (!item) return { ok: false, error: "Ürün bulunamadı" };
  await t.stockItem.update({ where: { id: item.id }, data: p.data });
  await audit({
    actorUserId: actor.userId,
    tenantId,
    action: "stock.imported",
    entity: "StockItem",
    entityId: item.id,
    // Değerler (maliyet gibi) loglanmaz; yalnız alan adları
    meta: { product: Object.keys(p.data) },
  });
  return { ok: true };
}
