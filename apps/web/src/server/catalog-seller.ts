/**
 * D2 — Satıcı tarafı dropship kataloğu:
 * - Yayındaki ürünleri listeleme (arama, filtre)
 * - "Mağazama ekle": katalog varyantı → firmanın DROPSHIP ürün kartı (fiyat kuralıyla)
 * - Otomatik senkron: tedarikçi stok/fiyat değiştirince bağlı ürün kartları güncellenir
 *   (stok değişimi veritabanı tetikleyicisiyle kanallara gider)
 * - Tedarikçi siparişleri (tedarikçi panelinden kargolama) ve aylık mutabakat (yalnız kayıt)
 */
import {
  chooseRoute,
  DEFAULT_PRICE_RULE,
  type PriceRule,
  sellPriceCents,
} from "@avrupadasat/core/catalog";
import { customsNotice } from "@avrupadasat/core/dropship";
import type { Prisma } from "@avrupadasat/db";
import { audit } from "./audit";
import { imagesOf } from "./catalog";
import { db } from "./db";
import { notifyUsers } from "./notifications";

type Tx = Prisma.TransactionClient;

/** Yayında sayılan ürün: ürün ve tedarikçi onaylı */
const LIVE = { status: "APPROVED", vendor: { status: "APPROVED" } } as const;

export interface CatalogFilter {
  q?: string;
  category?: string;
  /** "tr": Türkiye'den gönderim, "de": Almanya deposundan */
  shipFrom?: "tr" | "de";
  maxWholesaleCents?: number;
  page?: number;
}

export const CATALOG_PAGE_SIZE = 24;

export async function sellerCatalog(tenantId: string | null, f: CatalogFilter) {
  const q = f.q?.trim().slice(0, 80);
  const where: Prisma.CatalogProductWhereInput = {
    ...LIVE,
    ...(f.category ? { category: f.category } : {}),
    ...(f.shipFrom === "tr"
      ? { shipFromTr: true }
      : f.shipFrom === "de"
        ? { shipFromDe: true }
        : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { titleDe: { contains: q, mode: "insensitive" } },
            { brand: { contains: q, mode: "insensitive" } },
            { variants: { some: { vendorSku: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {}),
    variants: {
      some: {
        active: true,
        ...(f.maxWholesaleCents ? { wholesaleCents: { lte: f.maxWholesaleCents } } : {}),
      },
    },
  };
  const page = Math.max(1, Math.min(100, f.page ?? 1));
  const [total, rows] = await Promise.all([
    db().catalogProduct.count({ where }),
    db().catalogProduct.findMany({
      where,
      include: {
        vendor: { select: { name: true, city: true } },
        variants: {
          where: { active: true },
          orderBy: { wholesaleCents: "asc" },
          include: tenantId
            ? { stockItems: { where: { tenantId }, select: { id: true } } }
            : undefined,
        },
      },
      orderBy: { approvedAt: "desc" },
      skip: (page - 1) * CATALOG_PAGE_SIZE,
      take: CATALOG_PAGE_SIZE,
    }),
  ]);
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / CATALOG_PAGE_SIZE)),
    rows: rows.map((p) => ({
      ...p,
      imageCount: imagesOf(p).length,
      linked: p.variants.some(
        (v) => ((v as { stockItems?: unknown[] }).stockItems ?? []).length > 0,
      ),
    })),
  };
}

export async function catalogProductForSeller(tenantId: string, productId: string) {
  return db().catalogProduct.findFirst({
    where: { id: productId, ...LIVE },
    include: {
      vendor: { select: { name: true, city: true } },
      variants: {
        where: { active: true },
        orderBy: { vendorSku: "asc" },
        include: {
          stockItems: {
            where: { tenantId },
            select: {
              id: true,
              sku: true,
              priceCents: true,
              markupPct: true,
              markupFixedCents: true,
            },
          },
        },
      },
    },
  });
}

/**
 * Satılabilir stok: varyant aktif, tedarikçi onaylı ve ürün yayında (veya daha önce onaylanmış
 * olup içerik değişikliği nedeniyle yeniden incelemede) ise tedarikçi stoğu; değilse 0.
 * Satıcının kanalındaki içerik kendi onayladığı kopyadır; katalogdaki düzenleme onu değiştirmez.
 */
export function sellable(v: {
  stock: number;
  stockDe: number;
  active: boolean;
  product: {
    status: string;
    approvedAt: Date | null;
    shipFromTr: boolean;
    shipFromDe: boolean;
    vendor: { status: string };
  };
}) {
  const live =
    v.product.status === "APPROVED" ||
    (v.product.status === "PENDING" && v.product.approvedAt !== null);
  if (!v.active || !live || v.product.vendor.status !== "APPROVED") return 0;
  // D3: Türkiye stoğu + Almanya deposu stoğu (gönderim yeri açık olanlar)
  return (
    (v.product.shipFromTr ? Math.max(0, v.stock) : 0) +
    (v.product.shipFromDe ? Math.max(0, v.stockDe) : 0)
  );
}

/** Tenant için katalog tedarikçisini bulur veya oluşturur (portal bağlantısı yok; tedarikçi paneli kullanılır) */
async function supplierFor(tx: Tx, tenantId: string, vendorId: string, handlingDays: number) {
  const existing = await tx.supplier.findFirst({ where: { tenantId, vendorId } });
  if (existing) {
    if (!existing.active || existing.leadTimeDays !== handlingDays)
      await tx.supplier.update({
        where: { id: existing.id },
        data: { active: true, leadTimeDays: Math.max(existing.leadTimeDays, handlingDays) },
      });
    return existing.id;
  }
  const v = await tx.vendor.findUniqueOrThrow({ where: { id: vendorId } });
  return (
    await tx.supplier.create({
      data: {
        tenantId,
        vendorId,
        name: v.name,
        email: v.email,
        country: v.country,
        leadTimeDays: handlingDays,
      },
    })
  ).id;
}

export type AddResult = { ok: true; added: number; skipped: number } | { ok: false; error: string };

/**
 * Seçilen varyantları firmanın mağazasına ekler. Mevcut bağlantı atlanır (çift kayıt yok).
 * SKU çakışırsa sonuna -2, -3 eklenir. Almanca içerik varsa taslak olarak kopyalanır;
 * yoksa Türkçe girdi hazırlanır (satıcı içerik ekranında üretip onaylar).
 */
export async function addToStore(
  tenantId: string,
  actorUserId: string | null,
  variantIds: string[],
  rule: PriceRule = DEFAULT_PRICE_RULE,
): Promise<AddResult> {
  const ids = [...new Set(variantIds)].slice(0, 50);
  if (!ids.length) return { ok: false, error: "Varyant seçin" };
  if ((rule.markupPct ?? 0) < 0 || (rule.markupPct ?? 0) > 500)
    return { ok: false, error: "Marj %0–500 arasında olmalı" };
  if ((rule.markupFixedCents ?? 0) < 0 || (rule.markupFixedCents ?? 0) > 100_000)
    return { ok: false, error: "Sabit marj 0–1000 € arasında olmalı" };
  const variants = await db().catalogVariant.findMany({
    where: { id: { in: ids }, active: true, product: LIVE },
    include: { product: { include: { vendor: true } } },
  });
  if (!variants.length) return { ok: false, error: "Ürün yayında değil" };
  let added = 0;
  await db().$transaction(async (tx) => {
    for (const v of variants) {
      if (await tx.stockItem.findFirst({ where: { tenantId, catalogVariantId: v.id } })) continue;
      const p = v.product;
      const supplierId = await supplierFor(tx, tenantId, p.vendorId, p.handlingDays);
      const base = `DS-${v.vendorSku}`.toUpperCase().slice(0, 60);
      let sku = base;
      for (let n = 2; await tx.stockItem.findFirst({ where: { tenantId, sku } }); n++)
        sku = `${base}-${n}`;
      const img = imagesOf(p)[0];
      const name = v.optionLabel ? `${p.title} — ${v.optionLabel}` : p.title;
      const item = await tx.stockItem.create({
        data: {
          tenantId,
          sku,
          name: name.slice(0, 200),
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
          imageKey: img?.key ?? null,
          imageType: img?.type ?? null,
          fulfillmentMode: "DROPSHIP",
          supplierId,
          supplierSku: v.vendorSku,
          catalogVariantId: v.id,
          costCents: v.wholesaleCents,
          markupPct: rule.markupPct,
          markupFixedCents: rule.markupFixedCents,
          priceRound99: rule.round99,
          priceCents: sellPriceCents(v.wholesaleCents, rule),
          quantity: sellable(v),
        },
      });
      // Almanca içerik: katalogda hazırsa taslak olarak gelir; onay satıcıda (insan onayı)
      await tx.productContent.create({
        data: {
          tenantId,
          sku: item.sku,
          titleTr: name.slice(0, 300),
          featuresTr: p.descriptionTr.slice(0, 2000),
          ...(p.titleDe && p.descriptionDe
            ? {
                titleDe: p.titleDe,
                bulletsDe: p.bulletsDe ?? "",
                descriptionDe: p.descriptionDe,
                aiModel: "katalog",
              }
            : {}),
        } as never,
      });
      added++;
    }
    await audit(
      {
        actorUserId,
        tenantId,
        action: "catalog.linked",
        entity: "Tenant",
        entityId: tenantId,
        meta: { variants: variants.length, added, rule },
      },
      tx,
    );
  });
  return { ok: true, added, skipped: variants.length - added };
}

/** Fiyat kuralını günceller ve fiyatı yeniden hesaplar */
export async function setPriceRule(
  tenantId: string,
  stockItemId: string,
  rule: PriceRule,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const item = await db().stockItem.findFirst({
    where: { id: stockItemId, tenantId, catalogVariantId: { not: null } },
    include: { catalogVariant: true },
  });
  if (!item?.catalogVariant) return { ok: false, error: "Ürün bulunamadı" };
  await db().stockItem.update({
    where: { id: item.id },
    data: {
      markupPct: rule.markupPct,
      markupFixedCents: rule.markupFixedCents,
      priceRound99: rule.round99,
      priceCents: sellPriceCents(item.catalogVariant.wholesaleCents, rule),
    },
  });
  await audit({
    actorUserId,
    tenantId,
    action: "pricing.changed",
    entity: "StockItem",
    entityId: item.id,
    meta: { rule },
  });
  return { ok: true };
}

/** Bağlantıyı kaldırır: ürün kartı kalır ama stok 0 olur ve tedarikçiden güncellenmez */
export async function unlinkFromStore(tenantId: string, stockItemId: string, actorUserId: string) {
  const u = await db().stockItem.updateMany({
    where: { id: stockItemId, tenantId, catalogVariantId: { not: null } },
    data: { catalogVariantId: null, quantity: 0 },
  });
  if (u.count)
    await audit({
      actorUserId,
      tenantId,
      action: "catalog.unlinked",
      entity: "StockItem",
      entityId: stockItemId,
    });
  return u.count === 1;
}

/**
 * Katalogdaki değişikliği bağlı tüm ürün kartlarına yansıtır: stok (satılabilir), maliyet ve
 * kurallı fiyat. Kuralı olmayan (elle fiyatlanan) kartın fiyatına dokunulmaz.
 */
export async function syncCatalogLinks(
  where: { variantIds?: string[]; productIds?: string[]; vendorId?: string },
  tx?: Tx,
): Promise<number> {
  const c = tx ?? db();
  const variants = await c.catalogVariant.findMany({
    where: {
      ...(where.variantIds ? { id: { in: where.variantIds } } : {}),
      ...(where.productIds ? { productId: { in: where.productIds } } : {}),
      ...(where.vendorId ? { product: { vendorId: where.vendorId } } : {}),
      stockItems: { some: {} },
    },
    include: {
      product: {
        select: {
          status: true,
          approvedAt: true,
          shipFromTr: true,
          shipFromDe: true,
          vendor: { select: { status: true } },
        },
      },
      stockItems: true,
    },
  });
  let n = 0;
  for (const v of variants)
    for (const it of v.stockItems) {
      const hasRule = it.markupPct !== null || it.markupFixedCents !== null;
      const price = hasRule
        ? sellPriceCents(v.wholesaleCents, {
            markupPct: it.markupPct,
            markupFixedCents: it.markupFixedCents,
            round99: it.priceRound99,
          })
        : it.priceCents;
      const qty = sellable(v);
      if (it.quantity === qty && it.costCents === v.wholesaleCents && it.priceCents === price)
        continue;
      await c.stockItem.update({
        where: { id: it.id },
        data: { quantity: qty, costCents: v.wholesaleCents, priceCents: price },
      });
      n++;
    }
  return n;
}

/**
 * Katalog tedarikçisine düşen PO: tedarikçi stoğu düşer, bağlı kartlar güncellenir,
 * tedarikçi kullanıcılarına bildirim + e-posta. (dropship-orders.createDropshipOrders çağırır)
 */
export async function onVendorPurchaseOrder(
  tx: Tx,
  tenantId: string,
  vendorId: string,
  lines: { sku: string; quantity: number }[],
  poId?: string,
) {
  const items = await tx.stockItem.findMany({
    where: { tenantId, sku: { in: lines.map((l) => l.sku) }, catalogVariantId: { not: null } },
    select: { sku: true, catalogVariantId: true },
  });
  const byVariant = new Map<string, number>();
  for (const l of lines) {
    const vid = items.find((i) => i.sku === l.sku)?.catalogVariantId;
    if (vid) byVariant.set(vid, (byVariant.get(vid) ?? 0) + l.quantity);
  }
  const variants = await tx.catalogVariant.findMany({
    where: { id: { in: [...byVariant.keys()] }, product: { vendorId } },
    include: { product: { select: { shipFromTr: true, shipFromDe: true } } },
  });
  // D3: tümü Almanya stoğundan karşılanırsa depo yolu, değilse Türkiye
  const route = chooseRoute(
    variants.map((v) => ({
      quantity: byVariant.get(v.id) ?? 0,
      shipFromTr: v.product.shipFromTr,
      shipFromDe: v.product.shipFromDe,
      stock: v.stock,
      stockDe: v.stockDe,
    })),
  );
  for (const v of variants) {
    const q = byVariant.get(v.id) ?? 0;
    await tx.catalogVariant.update({
      where: { id: v.id },
      data:
        route === "DE"
          ? { stockDe: Math.max(0, v.stockDe - q) }
          : { stock: Math.max(0, v.stock - q) },
    });
  }
  if (poId && route === "DE")
    await tx.dropshipOrder.update({
      where: { id: poId },
      // Depo 1 iş günü içinde kargolar
      data: { route: "DE", dueBy: new Date(Date.now() + 86_400_000) },
    });
  if (byVariant.size) await syncCatalogLinks({ variantIds: [...byVariant.keys()] }, tx);
  // Almanya deposundan gidecek siparişte tedarikçinin yapacağı iş yok
  if (route === "DE") return;
  const members = await tx.vendorMember.findMany({ where: { vendorId }, select: { userId: true } });
  await notifyUsers(
    members.map((m) => m.userId),
    {
      type: "order",
      title: `Yeni dropship siparişi (${lines.reduce((a, l) => a + l.quantity, 0)} adet)`,
      href: "/tedarikci-paneli/siparisler",
      email: true,
    },
    tx,
  );
}

/* ——— Tedarikçi paneli: siparişler ——— */

export async function vendorOrders(vendorId: string, tab: "open" | "shipped") {
  const since = new Date(Date.now() - 60 * 86_400_000);
  const pos = await db().dropshipOrder.findMany({
    where: {
      supplier: { vendorId },
      ...(tab === "open" ? { status: "OPEN" } : { status: "SHIPPED", shippedAt: { gte: since } }),
    },
    include: { supplier: { select: { tenantId: true } } },
    orderBy: tab === "open" ? { dueBy: "asc" } : { shippedAt: "desc" },
    take: 300,
  });
  const [orders, tenants] = await Promise.all([
    db().order.findMany({
      where: { id: { in: pos.map((p) => p.orderId) } },
      select: {
        id: true,
        externalId: true,
        channel: true,
        shipToEnc: true,
        orderedAt: true,
        lines: { select: { sku: true, quantity: true, priceCents: true } },
      },
    }),
    db().tenant.findMany({
      where: { id: { in: [...new Set(pos.map((p) => p.tenantId))] } },
      select: { id: true, name: true, legalName: true },
    }),
  ]);
  const { shipToOf } = await import("./dropship");
  return pos.map((p) => {
    const o = orders.find((x) => x.id === p.orderId)!;
    const t = tenants.find((x) => x.id === p.tenantId)!;
    return {
      id: p.id,
      status: p.status,
      dueBy: p.dueBy,
      shippedAt: p.shippedAt,
      carrier: p.carrier,
      trackingNo: p.trackingNo,
      reference: o.externalId,
      orderedAt: o.orderedAt,
      seller: t.legalName ?? t.name,
      lines: p.lines as {
        sku: string;
        supplierSku: string | null;
        name: string;
        quantity: number;
        priceCents: number;
      }[],
      valueCents: p.valueCents,
      route: p.route as "TR" | "DE",
      // Adres yalnız tedarikçinin kendisi göndereceği açık siparişte (DE yolunda depo gönderir)
      shipTo: p.status === "OPEN" && p.route === "TR" ? shipToOf(o.shipToEnc) : null,
      // Gümrük eşiği gönderinin alıcıya satış değerine göre; tutarın kendisi tedarikçiye gösterilmez
      customs: customsNotice(
        o.lines
          .filter((l) => (p.lines as { sku: string }[]).some((x) => x.sku === l.sku))
          .reduce((a, l) => a + l.priceCents * l.quantity, 0),
      ),
    };
  });
}

/* ——— Aylık mutabakat (yalnız kayıt; ödeme aracılığı yok) ——— */

export function monthRange(ym: string): { from: Date; to: Date } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return { from: new Date(Date.UTC(y, mo - 1, 1)), to: new Date(Date.UTC(y, mo, 1)) };
}

export interface ReconRow {
  tenantId: string;
  seller: string;
  vendorId: string;
  vendor: string;
  orders: number;
  units: number;
  valueCents: number;
}

/**
 * Ay içinde kargolanan katalog PO'ları, satıcı × tedarikçi kırılımında. Değer toptan
 * fiyatla (PO satır fiyatı = satıcının maliyeti) hesaplanır.
 */
export async function reconciliation(
  ym: string,
  scope: { vendorId?: string; tenantId?: string } = {},
): Promise<ReconRow[]> {
  const r = monthRange(ym);
  if (!r) return [];
  const pos = await db().dropshipOrder.findMany({
    where: {
      status: "SHIPPED",
      shippedAt: { gte: r.from, lt: r.to },
      supplier: { vendorId: scope.vendorId ?? { not: null } },
      ...(scope.tenantId ? { tenantId: scope.tenantId } : {}),
    },
    include: { supplier: { include: { vendor: { select: { id: true, name: true } } } } },
  });
  const tenants = await db().tenant.findMany({
    where: { id: { in: [...new Set(pos.map((p) => p.tenantId))] } },
    select: { id: true, name: true, legalName: true },
  });
  const map = new Map<string, ReconRow>();
  for (const p of pos) {
    const v = p.supplier.vendor!;
    const k = `${p.tenantId}|${v.id}`;
    const row =
      map.get(k) ??
      ({
        tenantId: p.tenantId,
        seller: (() => {
          const t = tenants.find((x) => x.id === p.tenantId)!;
          return t.legalName ?? t.name;
        })(),
        vendorId: v.id,
        vendor: v.name,
        orders: 0,
        units: 0,
        valueCents: 0,
      } satisfies ReconRow);
    row.orders++;
    row.units += (p.lines as { quantity: number }[]).reduce((a, l) => a + l.quantity, 0);
    row.valueCents += p.valueCents;
    map.set(k, row);
  }
  return [...map.values()].sort(
    (a, b) => a.vendor.localeCompare(b.vendor, "tr") || a.seller.localeCompare(b.seller, "tr"),
  );
}

export function reconciliationCsv(ym: string, rows: ReconRow[]): string {
  const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [
    "ay;tedarikci;satici;siparis;adet;toptan_tutar_eur",
    ...rows.map((r) =>
      [
        ym,
        esc(r.vendor),
        esc(r.seller),
        r.orders,
        r.units,
        (r.valueCents / 100).toFixed(2).replace(".", ","),
      ].join(";"),
    ),
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Önceki ayın mutabakat bildirimi (ayın 1'inde zamanlanmış iş) */
export async function notifyMonthlyReconciliation(now = new Date()): Promise<number> {
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const ym = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
  const title = `${ym} dropship mutabakat raporu hazır`;
  // Ayda bir kez (zamanlanmış iş tekrar çalışırsa yeniden bildirim gitmez)
  if (await db().notification.findFirst({ where: { title }, select: { id: true } })) return 0;
  const rows = await reconciliation(ym);
  const vendors = new Set(rows.map((r) => r.vendorId));
  const tenants = new Set(rows.map((r) => r.tenantId));
  let sent = 0;
  for (const vendorId of vendors) {
    const members = await db().vendorMember.findMany({
      where: { vendorId },
      select: { userId: true },
    });
    await notifyUsers(
      members.map((m) => m.userId),
      {
        type: "report",
        title,
        href: `/tedarikci-paneli/mutabakat?ay=${ym}`,
        email: true,
      },
    );
    sent++;
  }
  const { notifyTenant } = await import("./notifications");
  for (const tenantId of tenants) {
    await notifyTenant(tenantId, {
      type: "report",
      title,
      href: `/panel/katalog/mutabakat?ay=${ym}`,
      email: true,
    });
    sent++;
  }
  return sent;
}

/* ——— D5: ana sayfa / dropshipping vitrini ——— */

export interface ShowcaseItem {
  id: string;
  title: string;
  category: string;
  hasImage: boolean;
  rrpCents: number;
  /** Yalnız giriş yapmış satıcı (müşteri firma) için */
  wholesaleCents?: number;
  fromDe: boolean;
  /** Mağaza açıksa ve ürün mağazadaysa */
  shopSlug?: string;
}

/**
 * Yayındaki son ürünler (tedarikçi yükleyip ekip onayladıkça otomatik). Toptan fiyat yalnız
 * satıcılara; ziyaretçi yalnız önerilen satış fiyatını görür. Sayılar gerçektir (uydurma yok).
 */
export async function showcase(opts: { seller: boolean; shopOpen: boolean; take?: number }) {
  const where = { ...LIVE } as const;
  const [rows, products, vendors] = await Promise.all([
    db().catalogProduct.findMany({
      where: { ...where, variants: { some: { active: true } } },
      include: { variants: { where: { active: true }, orderBy: { rrpCents: "asc" }, take: 1 } },
      orderBy: { approvedAt: "desc" },
      take: opts.take ?? 8,
    }),
    db().catalogProduct.count({ where }),
    db().vendor.count({
      where: { status: "APPROVED", products: { some: { status: "APPROVED" } } },
    }),
  ]);
  const items: ShowcaseItem[] = rows.map((p) => {
    const v = p.variants[0]!;
    return {
      id: p.id,
      title: p.title,
      category: p.category,
      hasImage: imagesOf(p).length > 0,
      rrpCents: v.rrpCents,
      ...(opts.seller ? { wholesaleCents: v.wholesaleCents } : {}),
      fromDe: p.shipFromDe && v.stockDe > 0,
      ...(opts.shopOpen && p.shopEnabled && p.titleDe ? { shopSlug: p.slug } : {}),
    };
  });
  return { items, products, vendors };
}
