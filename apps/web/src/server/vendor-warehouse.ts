/**
 * D3 — Tedarikçinin Almanya deposu: stok tedarikçinin adına, ayrı bir depo hesabında (Tenant,
 * vendorId dolu) tutulur. Böylece mal kabul, raf, sayım, toplama ve kargo mevcut depo akışıyla
 * çalışır. Katalogdaki "stockDe" bu hesaptaki satılabilir miktarın aynasıdır.
 *
 * Sipariş yolu: tüm satırlar DE stoğundan karşılanabiliyorsa PO "DE" olur → depo hesabında
 * karşılama siparişi açılır; depo kargolayınca PO kapanır ve takip numarası satıcının kanalına gider.
 */
import { randomBytes } from "node:crypto";
import { forTenant } from "@avrupadasat/db";
import { audit } from "./audit";
import { syncCatalogLinks } from "./catalog-seller";
import { db } from "./db";
import { EU_PARTY_REQUIRED } from "./eu-party";
import { notifyStaff } from "./notifications";
import { createWarehouseOrder, shipTo } from "./orders";
import { createAsn } from "./shipments";
import { slugify } from "./slug";

/** Depo hesabını bulur veya açar; DE ürünlerinin stok kartlarını hazırlar */
export async function ensureVendorWarehouse(vendorId: string, actorUserId: string) {
  const v = await db().vendor.findUniqueOrThrow({
    where: { id: vendorId },
    include: { warehouse: true },
  });
  if (v.status !== "APPROVED") throw new Error("Tedarikçi onaylı değil");
  let tenantId = v.warehouse?.id;
  if (!tenantId) {
    const t = await db().tenant.create({
      data: {
        name: `${v.name} (tedarikçi deposu)`,
        slug: `tedarikci-${slugify(v.name).slice(0, 40) || "depo"}-${randomBytes(3).toString("hex")}`,
        legalName: v.legalName,
        city: v.city,
        status: "ACTIVE",
        vendorId,
      },
    });
    tenantId = t.id;
    await audit({
      actorUserId,
      tenantId,
      action: "vendor.updated",
      entity: "Vendor",
      entityId: vendorId,
      meta: { warehouseOpened: true },
    });
    await notifyStaff("vendor.manage", {
      type: "task",
      title: `Tedarikçi Almanya deposu açtı: ${v.name} — AB sorumlu kişi/ithalatçı bilgisi gerekli`,
      href: `/admin/musteriler/${tenantId}`,
    });
  }
  await syncWarehouseItems(vendorId, tenantId);
  return tenantId;
}

/** DE gönderimli ürünlerin varyantları için depo stok kartları (SKU = tedarikçi SKU'su) */
async function syncWarehouseItems(vendorId: string, tenantId: string) {
  const variants = await db().catalogVariant.findMany({
    where: { product: { vendorId, shipFromDe: true, status: { not: "ARCHIVED" } } },
    include: { product: true },
  });
  for (const v of variants) {
    const p = v.product;
    const data = {
      name: (v.optionLabel ? `${p.title} — ${v.optionLabel}` : p.title).slice(0, 200),
      ean: v.ean,
      hsCode: p.hsCode,
      originCountry: p.originCountry,
      netWeightG: v.weightGrams,
      grossWeightG: v.weightGrams,
      lengthMm: v.lengthMm,
      widthMm: v.widthMm,
      heightMm: v.heightMm,
      category: p.category,
      gpsrManufacturer: p.gpsrManufacturer,
      gpsrResponsible: p.gpsrResponsible,
    };
    await db().stockItem.upsert({
      where: { tenantId_sku: { tenantId, sku: v.vendorSku } },
      create: { tenantId, sku: v.vendorSku, ...data },
      update: data,
    });
  }
}

/**
 * Depodaki satılabilir miktarı (quantity − reserved) katalog "stockDe"ye yansıtır ve değişen
 * varyantların satıcı kartlarını günceller. vendorId verilmezse tüm depo hesapları.
 */
export async function syncStockDe(vendorId?: string): Promise<number> {
  const tenants = await db().tenant.findMany({
    where: vendorId ? { vendorId } : { vendorId: { not: null } },
    select: { id: true, vendorId: true },
  });
  const changed: string[] = [];
  for (const t of tenants) {
    const items = await forTenant(db(), t.id).stockItem.findMany({
      select: { sku: true, quantity: true, reserved: true },
    });
    const qty = new Map(items.map((i) => [i.sku, Math.max(0, i.quantity - i.reserved)]));
    const variants = await db().catalogVariant.findMany({
      where: { product: { vendorId: t.vendorId! } },
      select: { id: true, vendorSku: true, stockDe: true },
    });
    for (const v of variants) {
      const de = qty.get(v.vendorSku) ?? 0;
      if (de === v.stockDe) continue;
      await db().catalogVariant.update({ where: { id: v.id }, data: { stockDe: de } });
      changed.push(v.id);
    }
  }
  if (changed.length) await syncCatalogLinks({ variantIds: changed });
  return changed.length;
}

export type VendorAsnInput = {
  reference: string;
  expectedAt?: Date;
  carrier?: string;
  pallets: number;
  cartons: number;
  lines: { sku: string; quantity: number }[];
};

/** Tedarikçi Almanya deposuna sevkiyat bildirir (yalnız kendi DE ürünleri) */
export async function vendorAsn(
  vendorId: string,
  actorUserId: string,
  input: VendorAsnInput,
): Promise<{ ok: true; shipmentId: string } | { ok: false; error: string }> {
  const lines = input.lines.filter((l) => l.sku && l.quantity > 0);
  if (!lines.length) return { ok: false, error: "En az bir ürün ve adet girin" };
  const own = await db().catalogVariant.findMany({
    where: {
      vendorSku: { in: lines.map((l) => l.sku) },
      product: { vendorId, shipFromDe: true },
    },
    select: { vendorSku: true },
  });
  const unknown = lines.filter((l) => !own.some((o) => o.vendorSku === l.sku)).map((l) => l.sku);
  if (unknown.length)
    return {
      ok: false,
      error: `Almanya deposundan gönderimi açık olmayan ürün: ${unknown.join(", ")}`,
    };
  try {
    const tenantId = await ensureVendorWarehouse(vendorId, actorUserId);
    const s = await createAsn(
      tenantId,
      {
        reference: input.reference,
        expectedAt: input.expectedAt,
        carrier: input.carrier,
        origin: "TR",
        pallets: input.pallets,
        cartons: input.cartons,
        lines,
      },
      actorUserId,
    );
    return { ok: true, shipmentId: s.id };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === EU_PARTY_REQUIRED) {
      await notifyStaff("vendor.manage", {
        type: "task",
        title:
          "Tedarikçi depoya sevkiyat bildirmek istiyor: AB sorumlu kişi / ithalatçı bilgisi eksik",
        href: `/admin/tedarikciler/${vendorId}`,
      });
      return {
        ok: false,
        error:
          "Almanya deposuna sevkiyat için ithalatçı ve AB sorumlu kişi bilgileri ekibimizce tamamlanmalı. Ekibe bildirildi; tamamlanınca tekrar deneyin.",
      };
    }
    return { ok: false, error: msg.startsWith("[") ? "Sevkiyat bilgilerini kontrol edin" : msg };
  }
}

export async function vendorWarehouseOverview(vendorId: string) {
  const t = await db().tenant.findUnique({ where: { vendorId }, select: { id: true } });
  if (!t) return null;
  const s = forTenant(db(), t.id);
  const [items, shipments] = await Promise.all([
    s.stockItem.findMany({
      select: { sku: true, name: true, quantity: true, reserved: true, location: true },
      orderBy: { sku: "asc" },
    }),
    s.shipment.findMany({
      select: {
        id: true,
        reference: true,
        stage: true,
        expectedAt: true,
        createdAt: true,
        _count: { select: { lines: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  return { tenantId: t.id, items, shipments };
}

/**
 * Yolu DE olup henüz depo siparişi açılmamış PO'lar için depo hesabında karşılama siparişi
 * açar (sipariş içe aktarımı işlem dışında çağırır; zamanlanmış iş de tekrar dener).
 */
export async function routeDePurchaseOrders(): Promise<number> {
  const pos = await db().dropshipOrder.findMany({
    where: { route: "DE", warehouseOrderId: null, status: "OPEN" },
    include: { supplier: { select: { vendorId: true } } },
    take: 200,
  });
  let n = 0;
  for (const po of pos) {
    const vendorId = po.supplier.vendorId;
    if (!vendorId) continue;
    const wh = await db().tenant.findUnique({ where: { vendorId }, select: { id: true } });
    if (!wh) continue;
    const order = await db().order.findUniqueOrThrow({
      where: { id: po.orderId },
      select: { shipToEnc: true },
    });
    const lines = (
      po.lines as {
        supplierSku: string | null;
        sku: string;
        quantity: number;
        priceCents: number;
      }[]
    ).map((l) => ({ sku: l.supplierSku ?? l.sku, quantity: l.quantity, priceCents: l.priceCents }));
    const r = await createWarehouseOrder(wh.id, `DS-${po.id}`, shipTo(order.shipToEnc), lines);
    if (r.orderId) {
      await db().dropshipOrder.update({
        where: { id: po.id },
        data: { warehouseOrderId: r.orderId },
      });
      n++;
    }
  }
  if (n) await syncStockDe();
  return n;
}
