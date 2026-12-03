/**
 * Dropshipping: tedarikçi yönetimi, tedarikçi portalı ve gönderim bildirimi.
 * Tedarikçi hesap açmaz; firmaya özel portal bağlantısıyla (token) yalnız kendi açık
 * siparişlerini görür ve takip numarası girer. Takip numarası satış kanalına iletilir.
 */
import { customsNotice } from "@avrupadasat/core/dropship";
import { forTenant, type SalesChannel } from "@avrupadasat/db";
import { decryptField, encryptField } from "@avrupadasat/db/crypto";
import { z } from "zod";
import { audit } from "./audit";
import { db } from "./db";
import type { MarketplaceAdapter } from "./marketplace";
import { notifyTenant } from "./notifications";
import { adapterFor, shipTo } from "./orders";
import { randomToken, sha256 } from "./tokens";

const supplierInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
  leadTimeDays: z.number().int().min(1).max(30),
});

export type SupplierResult = { ok: true; id: string; token: string } | { ok: false; error: string };

export async function createSupplier(
  tenantId: string,
  raw: unknown,
  actorUserId: string,
): Promise<SupplierResult> {
  const p = supplierInput.safeParse(raw);
  if (!p.success) return { ok: false, error: "Tedarikçi bilgilerini kontrol edin" };
  const token = randomToken();
  const s = await forTenant(db(), tenantId).supplier.create({
    data: {
      tenantId,
      ...p.data,
      email: p.data.email.toLowerCase(),
      portalTokenHash: sha256(token),
      portalTokenEnc: encryptField(token),
    },
  });
  await audit({
    actorUserId,
    tenantId,
    action: "supplier.created",
    entity: "Supplier",
    entityId: s.id,
  });
  return { ok: true, id: s.id, token };
}

/** Portal bağlantısını yeniler (eski bağlantı hemen geçersiz olur) */
export async function rotateSupplierToken(
  tenantId: string,
  supplierId: string,
  actorUserId: string,
): Promise<string | null> {
  const token = randomToken();
  const r = await forTenant(db(), tenantId).supplier.updateMany({
    // Katalog tedarikçisinin portal bağlantısı olmaz (tedarikçi panelini kullanır)
    where: { id: supplierId, vendorId: null },
    data: { portalTokenHash: sha256(token), portalTokenEnc: encryptField(token) },
  });
  if (!r.count) return null;
  await audit({
    actorUserId,
    tenantId,
    action: "supplier.token_rotated",
    entity: "Supplier",
    entityId: supplierId,
  });
  return token;
}

export async function setSupplierActive(
  tenantId: string,
  supplierId: string,
  active: boolean,
  actorUserId: string,
) {
  await forTenant(db(), tenantId).supplier.updateMany({
    where: { id: supplierId },
    data: { active },
  });
  await audit({
    actorUserId,
    tenantId,
    action: "supplier.updated",
    entity: "Supplier",
    entityId: supplierId,
    meta: { active },
  });
}

/** Ürünün gönderim modu: depo veya tedarikçi (dropship) */
export async function setProductFulfillment(
  tenantId: string,
  itemId: string,
  mode: "WAREHOUSE" | "DROPSHIP",
  supplierId: string | null,
  supplierSku: string | null,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = forTenant(db(), tenantId);
  if (mode === "DROPSHIP") {
    if (!supplierId) return { ok: false, error: "Tedarikçi seçin" };
    const sup = await t.supplier.findFirst({ where: { id: supplierId, active: true } });
    if (!sup) return { ok: false, error: "Tedarikçi bulunamadı" };
  }
  const item = await t.stockItem.findFirst({ where: { id: itemId } });
  if (!item) return { ok: false, error: "Ürün bulunamadı" };
  if (mode === "DROPSHIP" && item.reserved > 0)
    return { ok: false, error: "Depoda ayrılmış siparişi olan ürün dropship'e alınamaz" };
  await t.stockItem.updateMany({
    where: { id: itemId },
    data: {
      fulfillmentMode: mode,
      supplierId: mode === "DROPSHIP" ? supplierId : null,
      supplierSku: mode === "DROPSHIP" ? supplierSku?.trim().slice(0, 64) || null : null,
    },
  });
  await audit({
    actorUserId,
    tenantId,
    action: "stock.adjusted",
    entity: "StockItem",
    entityId: itemId,
    meta: { fulfillmentMode: mode, supplierId },
  });
  return { ok: true };
}

export async function supplierByToken(token: string) {
  if (!token || token.length > 100) return null;
  const s = await db().supplier.findUnique({ where: { portalTokenHash: sha256(token) } });
  return s?.active ? s : null;
}

export interface PortalLine {
  sku: string;
  supplierSku: string | null;
  name: string;
  quantity: number;
  priceCents: number;
}

/** Portal: tedarikçinin açık ve son 14 gün gönderilmiş siparişleri; alıcı adresi çözülür */
export async function supplierPortal(token: string) {
  const s = await supplierByToken(token);
  if (!s) return null;
  const since = new Date(Date.now() - 14 * 86_400_000);
  const [tenant, pos] = await Promise.all([
    db().tenant.findUniqueOrThrow({
      where: { id: s.tenantId },
      select: { name: true, legalName: true },
    }),
    db().dropshipOrder.findMany({
      where: {
        supplierId: s.id,
        OR: [{ status: "OPEN" }, { status: "SHIPPED", shippedAt: { gte: since } }],
      },
      orderBy: [{ status: "asc" }, { dueBy: "asc" }],
    }),
  ]);
  const orders = await db().order.findMany({
    where: { id: { in: pos.map((p) => p.orderId) }, tenantId: s.tenantId },
    select: { id: true, externalId: true, channel: true, shipToEnc: true, orderedAt: true },
  });
  const byId = new Map(orders.map((o) => [o.id, o]));
  return {
    supplier: { id: s.id, name: s.name },
    seller: tenant.legalName ?? tenant.name,
    orders: pos.map((p) => {
      const o = byId.get(p.orderId)!;
      return {
        id: p.id,
        status: p.status,
        dueBy: p.dueBy,
        shippedAt: p.shippedAt,
        carrier: p.carrier,
        trackingNo: p.trackingNo,
        reference: o.externalId,
        orderedAt: o.orderedAt,
        lines: p.lines as unknown as PortalLine[],
        valueCents: p.valueCents,
        // Alıcı adresi yalnız açık siparişte gösterilir (veri en aza indirme)
        shipTo: p.status === "OPEN" ? shipTo(o.shipToEnc) : null,
        customs: customsNotice(p.valueCents),
      };
    }),
  };
}

/**
 * Tedarikçi gönderimi bildirir: PO kapanır, takip numarası kanala iletilir. Siparişin tüm
 * satırları dropship ise ve tüm PO'lar gönderildiyse sipariş "Kargolandı" olur.
 */
export async function shipDropship(
  token: string,
  poId: string,
  carrier: string,
  trackingNo: string,
  adapter?: MarketplaceAdapter,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await supplierByToken(token);
  if (!s) return { ok: false, error: "Bağlantı geçersiz" };
  return shipDropshipAs(s, poId, carrier, trackingNo, adapter);
}

/**
 * Katalog tedarikçisi (D2) kendi panelinden kargolar: PO, tedarikçiye bağlı (vendorId) bir
 * firma tedarikçisine ait olmalı. Başka tedarikçinin PO'su bulunamaz.
 */
export async function shipDropshipForVendor(
  vendorId: string,
  actorUserId: string,
  poId: string,
  carrier: string,
  trackingNo: string,
  adapter?: MarketplaceAdapter,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const po = await db().dropshipOrder.findFirst({
    // DE yolundaki PO'yu depo kargolar; tedarikçi kapatamaz
    where: { id: poId, supplier: { vendorId }, route: "TR" },
    include: { supplier: true },
  });
  if (!po) return { ok: false, error: "Sipariş bulunamadı veya zaten gönderildi" };
  return shipDropshipAs(po.supplier, poId, carrier, trackingNo, adapter, actorUserId);
}

async function shipDropshipAs(
  s: { id: string; tenantId: string },
  poId: string,
  carrier: string,
  trackingNo: string,
  adapter?: MarketplaceAdapter,
  actorUserId: string | null = null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = carrier.trim().slice(0, 40);
  const tn = trackingNo.trim();
  if (c.length < 2) return { ok: false, error: "Kargo firmasını yazın" };
  if (!/^[A-Za-z0-9-]{6,40}$/.test(tn)) return { ok: false, error: "Geçersiz takip numarası" };
  const now = new Date();
  const done = await db().$transaction(async (tx) => {
    // Kiracı ve tedarikçi kapsamı: başka tedarikçinin PO'su güncellenemez
    const u = await tx.dropshipOrder.updateMany({
      where: { id: poId, supplierId: s.id, tenantId: s.tenantId, status: "OPEN" },
      data: { status: "SHIPPED", carrier: c, trackingNo: tn, shippedAt: now },
    });
    if (u.count !== 1) return null;
    const po = await tx.dropshipOrder.findUniqueOrThrow({ where: { id: poId } });
    const order = await tx.order.findFirstOrThrow({
      where: { id: po.orderId, tenantId: s.tenantId },
      include: { lines: true },
    });
    const all = await tx.dropshipOrder.findMany({ where: { orderId: order.id } });
    const dsSkus = new Set(all.flatMap((d) => (d.lines as { sku: string }[]).map((l) => l.sku)));
    const onlyDropship = order.lines.every((l) => dsSkus.has(l.sku));
    if (onlyDropship && all.every((d) => d.status === "SHIPPED"))
      await tx.order.update({
        where: { id: order.id },
        data: { status: "SHIPPED", carrier: c, trackingNo: tn, shippedAt: now },
      });
    await audit(
      {
        actorUserId,
        tenantId: s.tenantId,
        action: "order.updated",
        entity: "DropshipOrder",
        entityId: poId,
        meta: { dropshipShipped: true, carrier: c },
      },
      tx,
    );
    return { po, order };
  });
  if (!done) return { ok: false, error: "Sipariş bulunamadı veya zaten gönderildi" };
  // D4: mağaza (/shop) siparişi tamamen kargolandıysa alıcıya bildirim
  if (done.order.channel === "WEBSHOP") {
    const fresh = await db().order.findUnique({
      where: { id: done.order.id },
      select: { status: true },
    });
    if (fresh?.status === "SHIPPED") {
      const { onShopFulfilmentShipped } = await import("./shop");
      await onShopFulfilmentShipped(done.order.id, c, tn);
    }
  }
  const { po, order } = done;
  if (order.channel !== "MANUAL" && order.channel !== "WEBSHOP") {
    const poSkus = new Set((po.lines as { sku: string }[]).map((l) => l.sku));
    const conn = await db().marketplaceConnection.findFirst({
      where: { tenantId: s.tenantId, channel: order.channel },
    });
    const a =
      adapter ??
      (conn
        ? await adapterFor(
            s.tenantId,
            order.channel as SalesChannel,
            conn.mode,
            conn.credentialsEnc,
          )
        : null);
    await a
      ?.pushTracking(
        order.externalId,
        c,
        tn,
        order.lines
          .filter((l) => poSkus.has(l.sku))
          .map((l) => ({ externalLineId: l.externalLineId, quantity: l.quantity })),
      )
      .then(() =>
        db().dropshipOrder.update({ where: { id: po.id }, data: { trackingPushedAt: new Date() } }),
      )
      .catch(async (e: unknown) => {
        await db().dropshipOrder.update({
          where: { id: po.id },
          data: { trackingPushError: (e as Error).message.slice(0, 300) },
        });
        await notifyTenant(s.tenantId, {
          type: "marketplace",
          title: `Tedarikçi takip numarası kanala bildirilemedi: ${order.externalId}`,
          body: `${c} ${tn} — pazaryeri panelinden elle girin.`,
          href: "/panel/tedarikciler",
          email: true,
        });
      });
  }
  return { ok: true };
}

/** Gönderim süresi geçen açık PO'lar için firmaya bir kez hatırlatma */
export async function remindOverdueDropship(now = new Date()): Promise<number> {
  const due = await db().dropshipOrder.findMany({
    where: { status: "OPEN", dueBy: { lt: now }, remindedAt: null },
    include: { supplier: { select: { name: true } } },
    take: 500,
  });
  for (const d of due) {
    await notifyTenant(d.tenantId, {
      type: "order",
      title: `Tedarikçi gönderimi gecikti: ${d.supplier.name}`,
      body: "Tedarikçinin gönderim süresi doldu; tedarikçiyle iletişime geçin.",
      href: "/panel/tedarikciler",
      email: true,
    });
    await db().dropshipOrder.update({ where: { id: d.id }, data: { remindedAt: now } });
  }
  return due.length;
}

export const portalLink = (appUrl: string, enc: string | null) =>
  enc ? `${appUrl}/tedarikci/${decryptField(enc)}` : null;

/** Tedarikçi paneli için alıcı adresi çözümü (yalnız açık PO'da gösterilir) */
export const shipToOf = shipTo;

/**
 * D3: Tedarikçi depo hesabındaki karşılama siparişi kargolandı → bağlı katalog PO'su kapanır,
 * takip numarası satıcının siparişine ve kanalına gider.
 */
export async function completeWarehousePo(
  warehouseOrderId: string,
  carrier: string,
  trackingNo: string,
  actorUserId: string,
) {
  const po = await db().dropshipOrder.findFirst({
    where: { warehouseOrderId, route: "DE", status: "OPEN" },
    include: { supplier: true },
  });
  if (!po) return null;
  return shipDropshipAs(po.supplier, po.id, carrier, trackingNo, undefined, actorUserId);
}
