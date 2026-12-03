import { decryptField, encryptField } from "@avrupadasat/db/crypto";
import { z } from "zod";
import { backoffMs } from "@avrupadasat/core/channel-sync";
import { forTenant, Prisma, type ReturnCondition, type SalesChannel } from "@avrupadasat/db";
import { amazonAdapter, SPAPI_EU_SANDBOX, type AmazonCredentials } from "./amazon";
import { EBAY_SANDBOX_API, ebayAdapter, type EbayCredentials } from "./ebay";
import { SHOP_DOMAIN_RE, shopifyAdapter, type ShopifyCredentials } from "./shopify";
import { audit } from "./audit";
import { db } from "./db";
import { notifyTenant } from "./notifications";
import {
  liveAdapter,
  mockAdapter,
  type ExternalOrder,
  type MarketplaceAdapter,
} from "./marketplace";
import { addToLots, lotNote, takeFromLots, type LotRef } from "./lots";
import { createDropshipOrders, dropshipMap, splitOrderLines } from "./dropship-orders";
import { emit } from "./outbox";
import { registrationState } from "./panel";

export type OpResult<T = unknown> = ({ ok: true } & T) | { ok: false; reason: string };

export async function connectChannel(
  tenantId: string,
  channel: SalesChannel,
  actorUserId: string,
): Promise<OpResult> {
  if ((await registrationState(tenantId)).salesLocked) {
    return { ok: false, reason: "Satış kanalları vergi numaraları tamamlanınca açılır" };
  }
  const t = forTenant(db(), tenantId);
  const existing = await t.marketplaceConnection.findFirst({ where: { channel } });
  if (existing) return { ok: false, reason: "Bu kanal zaten bağlı" };
  await t.marketplaceConnection.create({
    data: { channel, mode: process.env.INTEGRATIONS_MODE === "live" ? "live" : "mock" } as never,
  });
  await audit({
    actorUserId,
    tenantId,
    action: "tenant.updated",
    entity: "MarketplaceConnection",
    meta: { channel },
  });
  return { ok: true };
}

const sandbox = () => process.env.INTEGRATIONS_SANDBOX === "1";

/** Kanal + şifreli kimlik bilgisinden canlı adaptör; eksik yapılandırmada açık hata veren adaptör */
export function liveAdapterFor(
  channel: SalesChannel,
  credentialsEnc: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): MarketplaceAdapter {
  if (!credentialsEnc) return liveAdapter(channel);
  const creds = JSON.parse(decryptField(credentialsEnc)) as Record<string, string>;
  if (channel === "AMAZON" && env.AMAZON_SP_API_CLIENT_ID && env.AMAZON_SP_API_CLIENT_SECRET) {
    return amazonAdapter(creds as unknown as AmazonCredentials, {
      clientId: env.AMAZON_SP_API_CLIENT_ID,
      clientSecret: env.AMAZON_SP_API_CLIENT_SECRET,
      endpoint: sandbox() ? SPAPI_EU_SANDBOX : undefined,
    });
  }
  if (channel === "EBAY" && env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET) {
    return ebayAdapter(creds as unknown as EbayCredentials, {
      clientId: env.EBAY_CLIENT_ID,
      clientSecret: env.EBAY_CLIENT_SECRET,
      endpoint: sandbox() ? EBAY_SANDBOX_API : undefined,
    });
  }
  if (channel === "WEBSHOP") return shopifyAdapter(creds as unknown as ShopifyCredentials);
  return liveAdapter(channel);
}

export async function adapterFor(
  tenantId: string,
  channel: SalesChannel,
  mode: string,
  credentialsEnc?: string | null,
): Promise<MarketplaceAdapter> {
  if (mode === "live") return liveAdapterFor(channel, credentialsEnc);
  const skus = (
    await forTenant(db(), tenantId).stockItem.findMany({
      where: { quantity: { gt: 0 } },
      select: { sku: true },
      orderBy: { sku: "asc" },
    })
  ).map((s) => s.sku);
  return mockAdapter(channel, skus);
}

/** Panelde gösterilebilecek bağlantı hataları (URL'den gelen metin yalnız bu listedeyse gösterilir) */
export const LIVE_CONNECT_ERRORS: ReadonlySet<string> = new Set([
  "Satış kanalları vergi numaraları tamamlanınca açılır",
  "Geçersiz Amazon kimlik bilgisi",
  "Geçersiz eBay refresh token",
  "Mağaza alan adı ornek.myshopify.com biçiminde olmalı",
  "Geçersiz Shopify erişim anahtarı",
  "Geçersiz depo konumu (gid://shopify/Location/…)",
]);

export type LiveCredentialInput =
  | { channel: "AMAZON"; refreshToken: string; sellerId: string }
  | { channel: "EBAY"; refreshToken: string }
  | {
      channel: "WEBSHOP";
      shop: string;
      accessToken: string;
      locationId: string;
      webhookSecret?: string;
    };

/** Girdiyi doğrular; geçerliyse saklanacak kimlik bilgisi ve gizli olmayan hesap tanımını döner */
export function validateLiveCredentials(
  input: LiveCredentialInput,
):
  | { ok: true; creds: Record<string, string>; account: string | null }
  | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason });
  switch (input.channel) {
    case "AMAZON":
      if (
        !/^Atzr\|[A-Za-z0-9_\-|=+/]{20,}$/.test(input.refreshToken) ||
        !/^[A-Z0-9]{8,20}$/.test(input.sellerId)
      )
        return bad("Geçersiz Amazon kimlik bilgisi");
      return {
        ok: true,
        creds: { refreshToken: input.refreshToken, sellerId: input.sellerId },
        account: input.sellerId,
      };
    case "EBAY":
      if (!/^v\^1\.1#[\x21-\x7e]{20,}$/.test(input.refreshToken))
        return bad("Geçersiz eBay refresh token");
      return { ok: true, creds: { refreshToken: input.refreshToken }, account: null };
    case "WEBSHOP": {
      const shop = input.shop
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "");
      if (!SHOP_DOMAIN_RE.test(shop))
        return bad("Mağaza alan adı ornek.myshopify.com biçiminde olmalı");
      if (!/^shpat_[a-f0-9]{32}$/.test(input.accessToken))
        return bad("Geçersiz Shopify erişim anahtarı");
      if (!/^gid:\/\/shopify\/Location\/\d+$/.test(input.locationId))
        return bad("Geçersiz depo konumu (gid://shopify/Location/…)");
      const creds: Record<string, string> = {
        shop,
        accessToken: input.accessToken,
        locationId: input.locationId,
      };
      if (input.webhookSecret) creds.webhookSecret = input.webhookSecret;
      return { ok: true, creds, account: shop };
    }
  }
}

/** Canlı kanal bağlantısı: kimlik bilgileri şifreli saklanır, düz metin hiçbir yerde tutulmaz */
export async function connectLive(
  tenantId: string,
  input: LiveCredentialInput,
  actorUserId: string,
): Promise<OpResult> {
  if ((await registrationState(tenantId)).salesLocked) {
    return { ok: false, reason: "Satış kanalları vergi numaraları tamamlanınca açılır" };
  }
  const v = validateLiveCredentials(input);
  if (!v.ok) return v;
  const t = forTenant(db(), tenantId);
  const existing = await t.marketplaceConnection.findFirst({ where: { channel: input.channel } });
  const data = {
    mode: "live",
    status: "ACTIVE",
    credentialsEnc: encryptField(JSON.stringify(v.creds)),
    externalAccount: v.account,
  };
  if (existing) await t.marketplaceConnection.update({ where: { id: existing.id }, data });
  else await t.marketplaceConnection.create({ data: { channel: input.channel, ...data } as never });
  await audit({
    actorUserId,
    tenantId,
    action: "tenant.updated",
    entity: "MarketplaceConnection",
    meta: { channel: input.channel, mode: "live" },
  });
  return { ok: true };
}

/** Geriye dönük uyumluluk */
export function connectAmazonLive(tenantId: string, creds: AmazonCredentials, actorUserId: string) {
  return connectLive(tenantId, { channel: "AMAZON", ...creds }, actorUserId);
}

/** Siparişleri içe aktarır (idempotent) ve stoğu rezerve eder */
export async function syncOrders(
  tenantId: string,
  channel: SalesChannel,
  adapter?: MarketplaceAdapter,
): Promise<OpResult<{ imported: number; held: number }>> {
  const t = forTenant(db(), tenantId);
  const conn = await t.marketplaceConnection.findFirst({ where: { channel } });
  if (!conn) return { ok: false, reason: "Kanal bağlı değil" };
  if ((await registrationState(tenantId)).salesLocked)
    return { ok: false, reason: "Satış kilitli" };
  const a = adapter ?? (await adapterFor(tenantId, channel, conn.mode, conn.credentialsEnc));
  let external: ExternalOrder[];
  try {
    external = await a.fetchOrders(conn.lastSyncAt);
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await t.marketplaceConnection.update({
      where: { id: conn.id },
      data: {
        lastError: msg,
        lastErrorAt: new Date(),
        failCount: conn.failCount + 1,
        nextAttemptAt: new Date(Date.now() + backoffMs(conn.failCount + 1)),
      },
    });
    // Aynı hata için tekrar tekrar bildirim üretme: yalnız yeni hata mesajında
    if (conn.lastError !== msg)
      await notifyTenant(tenantId, {
        type: "marketplace",
        title: `${channel === "AMAZON" ? "Amazon.de" : channel === "EBAY" ? "eBay.de" : "Web mağaza"} senkronizasyon hatası`,
        body: msg,
        href: "/panel/pazaryerleri",
        email: true,
      });
    return { ok: false, reason: msg };
  }
  let imported = 0;
  let held = 0;
  for (const ext of external) {
    const r = await importOne(tenantId, channel, ext);
    if (r === "imported") imported++;
    if (r === "held") {
      imported++;
      held++;
    }
  }
  await t.marketplaceConnection.update({
    where: { id: conn.id },
    data: {
      lastSyncAt: new Date(),
      lastError: null,
      lastErrorAt: null,
      failCount: 0,
      nextAttemptAt: null,
    },
  });
  await routeDe();
  return { ok: true, imported, held };
}

type OrderExtra = { buyerCompany?: string | null; buyerReference?: string | null };

async function importOne(
  tenantId: string,
  channel: SalesChannel,
  ext: ExternalOrder,
  extra: OrderExtra = {},
): Promise<"imported" | "held" | "duplicate"> {
  try {
    return await db().$transaction(async (tx) => {
      // Dropship ürünleri depodan ayrılmaz; tedarikçi siparişi (PO) açılır
      const { warehouse, bySupplier } = splitOrderLines(ext.lines, await dropshipMap(tx, tenantId));
      const order = await tx.order.create({
        data: {
          tenantId,
          channel,
          externalId: ext.externalId,
          shipToEnc: encryptField(JSON.stringify(ext.buyer)),
          country: ext.buyer.country,
          itemsCents: ext.lines.reduce((s, l) => s + l.priceCents * l.quantity, 0),
          orderedAt: ext.orderedAt,
          ...extra,
          lines: { create: ext.lines.map((l) => ({ ...l, tenantId })) },
        },
      });
      // Rezervasyon: koşullu güncelleme ile yarış durumunda negatif stok oluşmaz
      let ok = true;
      for (const l of warehouse) {
        const n = await tx.$executeRaw`
          UPDATE "StockItem" SET "reserved" = "reserved" + ${l.quantity}
          WHERE "tenantId" = ${tenantId} AND "sku" = ${l.sku} AND "quantity" - "reserved" >= ${l.quantity}`;
        if (n !== 1) {
          ok = false;
          break;
        }
      }
      if (!ok) {
        // Kısmi rezervasyonu geri al: işlemi iptal edip siparişi beklemede olarak yeniden yaz
        throw new HoldError();
      }
      await tx.order.update({ where: { id: order.id }, data: { status: "ALLOCATED" } });
      // Depodan gönderilecek satır yoksa toplama iş emri açılmaz
      if (warehouse.length)
        await tx.workOrder.create({ data: { tenantId, orderId: order.id, type: "PICK_PACK" } });
      if (bySupplier.size) await createDropshipOrders(tx, tenantId, order.id, bySupplier);
      await emit(
        tx,
        "order.created.v1",
        { orderId: order.id, channel, status: "ALLOCATED" },
        { tenantId, idempotencyKey: `order:${tenantId}:${channel}:${ext.externalId}` },
      );
      return "imported" as const;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return "duplicate";
    if (e instanceof HoldError) {
      await db()
        .order.create({
          data: {
            tenantId,
            channel,
            externalId: ext.externalId,
            status: "ON_HOLD",
            holdReason: "Yetersiz stok",
            shipToEnc: encryptField(JSON.stringify(ext.buyer)),
            country: ext.buyer.country,
            itemsCents: ext.lines.reduce((s, l) => s + l.priceCents * l.quantity, 0),
            orderedAt: ext.orderedAt,
            ...extra,
            lines: { create: ext.lines.map((l) => ({ ...l, tenantId })) },
          },
        })
        .catch(() => undefined);
      return "held";
    }
    throw e;
  }
}

class HoldError extends Error {}

const manualSchema = z.object({
  buyerCompany: z.string().trim().max(120).optional(),
  buyerReference: z.string().trim().max(60).optional(),
  name: z.string().trim().min(2, "Alıcı adı gerekli").max(120),
  street: z.string().trim().min(3, "Adres gerekli").max(160),
  zip: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9 -]{3,10}$/, "Posta kodu geçersiz"),
  city: z.string().trim().min(2, "Şehir gerekli").max(80),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Ülke kodu iki harf (DE, AT…)"),
  lines: z
    .array(
      z.object({
        sku: z.string().trim().min(1).max(64),
        quantity: z.number().int().min(1).max(100_000),
        priceCents: z.number().int().min(0).max(100_000_000),
      }),
    )
    .min(1, "En az bir ürün satırı gerekli")
    .max(100),
});
export type ManualOrderInput = z.input<typeof manualSchema>;

/**
 * Elle / B2B sipariş: firma kendi müşterisinden aldığı siparişi girer. Stok, pazaryeri
 * siparişleriyle aynı yoldan ayrılır; yetmezse sipariş "Beklemede" açılır.
 */
export async function createManualOrder(
  tenantId: string,
  input: ManualOrderInput,
  actorUserId: string,
): Promise<
  OpResult<{ orderId: string; held: boolean }> & { fieldErrors?: Record<string, string> }
> {
  const p = manualSchema.safeParse(input);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, reason: "Formu kontrol edin", fieldErrors };
  }
  if ((await registrationState(tenantId)).salesLocked)
    return { ok: false, reason: "Satış kilitli: vergi kayıtları tamamlanınca sipariş girilebilir" };
  const d = p.data;
  const merged = new Map<string, { sku: string; quantity: number; priceCents: number }>();
  for (const l of d.lines) {
    const m = merged.get(l.sku);
    if (m) m.quantity += l.quantity;
    else merged.set(l.sku, { ...l });
  }
  const lines = [...merged.values()];
  const known = await forTenant(db(), tenantId).stockItem.findMany({
    where: { sku: { in: lines.map((l) => l.sku) } },
    select: { sku: true },
  });
  const unknown = lines.filter((l) => !known.some((k) => k.sku === l.sku)).map((l) => l.sku);
  if (unknown.length) return { ok: false, reason: `Katalogda olmayan ürün: ${unknown.join(", ")}` };
  const now = new Date();
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, "");
  const externalId = `M-${stamp}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const r = await importOne(
    tenantId,
    "MANUAL",
    {
      externalId,
      orderedAt: now,
      buyer: { name: d.name, street: d.street, zip: d.zip, city: d.city, country: d.country },
      lines,
    },
    { buyerCompany: d.buyerCompany || null, buyerReference: d.buyerReference || null },
  );
  if (r === "duplicate") return { ok: false, reason: "Tekrar deneyin" };
  const o = await forTenant(db(), tenantId).order.findFirstOrThrow({
    where: { channel: "MANUAL", externalId },
    select: { id: true },
  });
  await audit({
    actorUserId,
    tenantId,
    action: "order.updated",
    entity: "Order",
    entityId: o.id,
    meta: { created: "MANUAL", held: r === "held" },
  });
  await routeDe();
  return { ok: true, orderId: o.id, held: r === "held" };
}

/**
 * D3: tedarikçi depo hesabında karşılama siparişi (katalog PO'su Almanya deposundan gönderilir).
 * Satış kilidi uygulanmaz (müşteri firması değil); stok ayrılır, depo iş emri açılır.
 */
export async function createWarehouseOrder(
  tenantId: string,
  externalId: string,
  buyer: { name: string; street: string; zip: string; city: string; country: string },
  lines: { sku: string; quantity: number; priceCents: number }[],
  channel: "MANUAL" | "WEBSHOP" = "MANUAL",
) {
  const r = await importOne(tenantId, channel, {
    externalId,
    orderedAt: new Date(),
    buyer,
    lines,
  });
  const o = await forTenant(db(), tenantId).order.findFirst({
    where: { channel, externalId },
    select: { id: true },
  });
  return { result: r, orderId: o?.id ?? null };
}

/** D3: Almanya deposu yolundaki katalog PO'ları için depo siparişi (işlem dışında) */
async function routeDe() {
  const { routeDePurchaseOrders } = await import("./vendor-warehouse");
  await routeDePurchaseOrders().catch((e: unknown) =>
    console.error("[dropship] DE yönlendirme", (e as Error).message),
  );
}

/** Beklemedeki siparişi stok geldikten sonra yeniden dener */
export async function retryHeld(tenantId: string, orderId: string): Promise<OpResult> {
  const t = forTenant(db(), tenantId);
  const o = await t.order.findFirst({
    where: { id: orderId, status: "ON_HOLD" },
    include: { lines: true },
  });
  if (!o) return { ok: false, reason: "Beklemede sipariş bulunamadı" };
  try {
    await db().$transaction(async (tx) => {
      const { warehouse, bySupplier } = splitOrderLines(o.lines, await dropshipMap(tx, tenantId));
      for (const l of warehouse) {
        const n = await tx.$executeRaw`
          UPDATE "StockItem" SET "reserved" = "reserved" + ${l.quantity}
          WHERE "tenantId" = ${tenantId} AND "sku" = ${l.sku} AND "quantity" - "reserved" >= ${l.quantity}`;
        if (n !== 1) throw new HoldError();
      }
      await tx.order.update({
        where: { id: o.id },
        data: { status: "ALLOCATED", holdReason: null },
      });
      if (warehouse.length)
        await tx.workOrder.create({ data: { tenantId, orderId: o.id, type: "PICK_PACK" } });
      if (bySupplier.size) await createDropshipOrders(tx, tenantId, o.id, bySupplier);
    });
    await routeDe();
    return { ok: true };
  } catch (e) {
    if (e instanceof HoldError) return { ok: false, reason: "Stok hâlâ yetersiz" };
    throw e;
  }
}

/** Paketleme tamam: stok düşer, rezervasyon kalkar, takip pazaryerine iletilir */
export async function shipOrder(
  tenantId: string,
  orderId: string,
  carrier: string,
  trackingNo: string,
  actorUserId: string,
  adapter?: MarketplaceAdapter,
): Promise<OpResult> {
  if (!/^[A-Za-z0-9-]{6,40}$/.test(trackingNo))
    return { ok: false, reason: "Geçersiz takip numarası" };
  const t = forTenant(db(), tenantId);
  const o = await t.order.findFirst({ where: { id: orderId }, include: { lines: true } });
  if (!o) return { ok: false, reason: "Sipariş bulunamadı" };
  if (o.status !== "ALLOCATED" && o.status !== "PACKED")
    return { ok: false, reason: "Yalnız hazırlanan veya paketlenen sipariş kargolanabilir" };
  // Dropship satırları tedarikçi gönderir: depo stoğundan düşülmez, bu takip numarasıyla bildirilmez
  const dsSkus = new Set(
    (await t.dropshipOrder.findMany({ where: { orderId: o.id }, select: { lines: true } })).flatMap(
      (d) => (d.lines as { sku: string }[]).map((l) => l.sku),
    ),
  );
  const whLines = o.lines.filter((l) => !dsSkus.has(l.sku));
  if (!whLines.length)
    return { ok: false, reason: "Bu siparişin tüm ürünleri tedarikçiden gönderilir" };
  await db().$transaction(async (tx) => {
    for (const l of whLines) {
      await tx.stockItem.update({
        where: { tenantId_sku: { tenantId, sku: l.sku } },
        data: { quantity: { decrement: l.quantity }, reserved: { decrement: l.quantity } },
      });
      // FEFO: önce SKT'si en yakın parti; düşülen partiler satıra yazılır (izlenebilirlik, iade)
      const { taken, expiredUsed } = await takeFromLots(tx, tenantId, l.sku, l.quantity);
      await tx.orderLine.update({ where: { id: l.id }, data: { lots: taken } });
      await tx.stockMovement.create({
        data: {
          tenantId,
          sku: l.sku,
          delta: -l.quantity,
          reason: "ORDER",
          refId: o.id,
          actorUserId,
          lotNo: taken.length === 1 ? taken[0]!.lotNo : null,
          note:
            [
              lotNote(taken),
              expiredUsed ? `UYARI: ${expiredUsed} adet SKT'si geçmiş partiden` : null,
            ]
              .filter(Boolean)
              .join(" · ") || null,
        },
      });
    }
    await tx.order.update({
      where: { id: o.id },
      data: { status: "SHIPPED", carrier, trackingNo, shippedAt: new Date() },
    });
    await tx.workOrder.updateMany({
      where: { orderId: o.id, status: "OPEN" },
      data: { status: "DONE", completedAt: new Date(), completedById: actorUserId },
    });
    await emit(
      tx,
      "order.shipped.v1",
      { orderId: o.id, channel: o.channel, carrier, trackingNo },
      { tenantId },
    );
    await audit(
      {
        actorUserId,
        tenantId,
        action: "order.updated",
        entity: "Order",
        entityId: o.id,
        meta: { status: "SHIPPED" },
      },
      tx,
    );
  });
  if (o.channel !== "MANUAL" && o.channel !== "WEBSHOP") {
    const conn = await t.marketplaceConnection.findFirst({ where: { channel: o.channel } });
    const a =
      adapter ??
      (conn ? await adapterFor(tenantId, o.channel, conn.mode, conn.credentialsEnc) : null);
    // Takip bildirimi başarısız olursa kargo geri alınmaz; kaydedilir ve günlük işte yeniden denenir
    await a
      ?.pushTracking(
        o.externalId,
        carrier,
        trackingNo,
        whLines.map((l) => ({ externalLineId: l.externalLineId, quantity: l.quantity })),
      )
      .then(() =>
        db().order.update({
          where: { id: o.id },
          data: { trackingPushedAt: new Date(), trackingPushError: null },
        }),
      )
      .catch(async (e: unknown) => {
        await db().order.update({
          where: { id: o.id },
          data: {
            trackingPushError: (e as Error).message.slice(0, 300),
            trackingPushAttempts: 1,
            trackingNextAttemptAt: new Date(Date.now() + backoffMs(1)),
          },
        });
        await audit({
          actorUserId,
          tenantId,
          action: "order.updated",
          entity: "Order",
          entityId: o.id,
          meta: { trackingPushFailed: (e as Error).message.slice(0, 200) },
        });
      });
  }
  // D3: tedarikçi depo hesabında katalog PO'sunun karşılama siparişi → PO kapanır, satıcıya iletilir
  if (o.channel === "MANUAL" && o.externalId.startsWith("DS-")) {
    const { completeWarehousePo } = await import("./dropship");
    await completeWarehousePo(o.id, carrier, trackingNo, actorUserId);
  }
  return { ok: true };
}

/** Paketleme tamam (stok hâlâ ayrılmış; kargoya verilince düşer) */
export async function packOrder(
  tenantId: string,
  orderId: string,
  cartons: number,
  actorUserId: string,
): Promise<OpResult> {
  if (!Number.isInteger(cartons) || cartons < 1 || cartons > 500)
    return { ok: false, reason: "Koli sayısı 1–500 olmalı" };
  const t = forTenant(db(), tenantId);
  const o = await t.order.findFirst({ where: { id: orderId } });
  if (!o) return { ok: false, reason: "Sipariş bulunamadı" };
  if (o.status !== "ALLOCATED")
    return { ok: false, reason: "Yalnız hazırlanan sipariş paketlenir" };
  await db().$transaction(async (tx) => {
    await tx.order.update({ where: { id: o.id }, data: { status: "PACKED" } });
    await tx.workOrder.updateMany({
      where: { orderId: o.id, status: "OPEN" },
      data: { cartons },
    });
    await audit(
      {
        actorUserId,
        tenantId,
        action: "order.updated",
        entity: "Order",
        entityId: o.id,
        meta: { status: "PACKED", cartons },
      },
      tx,
    );
  });
  return { ok: true };
}

/** Teslim teyidi (kargo takibinden veya pazaryerinden gelen bilgiyle ekip işaretler) */
export async function markDelivered(
  tenantId: string,
  orderId: string,
  actorUserId: string,
): Promise<OpResult> {
  const t = forTenant(db(), tenantId);
  const o = await t.order.findFirst({ where: { id: orderId } });
  if (!o) return { ok: false, reason: "Sipariş bulunamadı" };
  if (o.status !== "SHIPPED")
    return { ok: false, reason: "Yalnız kargodaki sipariş teslim edilir" };
  await t.order.update({
    where: { id: o.id },
    data: { status: "DELIVERED", deliveredAt: new Date() },
  });
  await audit({
    actorUserId,
    tenantId,
    action: "order.updated",
    entity: "Order",
    entityId: o.id,
    meta: { status: "DELIVERED" },
  });
  return { ok: true };
}

export async function cancelOrder(
  tenantId: string,
  orderId: string,
  actorUserId: string,
): Promise<OpResult> {
  const t = forTenant(db(), tenantId);
  const o = await t.order.findFirst({ where: { id: orderId }, include: { lines: true } });
  if (!o) return { ok: false, reason: "Sipariş bulunamadı" };
  if (!["NEW", "ON_HOLD", "ALLOCATED", "PACKED"].includes(o.status))
    return { ok: false, reason: "Kargolanmış sipariş iptal edilemez" };
  await db().$transaction(async (tx) => {
    if (o.status === "ALLOCATED" || o.status === "PACKED") {
      for (const l of o.lines) {
        await tx.stockItem.update({
          where: { tenantId_sku: { tenantId, sku: l.sku } },
          data: { reserved: { decrement: l.quantity } },
        });
      }
    }
    await tx.order.update({ where: { id: o.id }, data: { status: "CANCELLED" } });
    await tx.workOrder.updateMany({
      where: { orderId: o.id, status: "OPEN" },
      data: { status: "CANCELLED" },
    });
    await audit(
      {
        actorUserId,
        tenantId,
        action: "order.updated",
        entity: "Order",
        entityId: o.id,
        meta: { status: "CANCELLED" },
      },
      tx,
    );
  });
  return { ok: true };
}

export async function registerReturn(
  tenantId: string,
  input: { orderId?: string; sku: string; quantity: number; reason?: string },
  actorUserId: string,
): Promise<OpResult<{ id: string }>> {
  const t = forTenant(db(), tenantId);
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 10_000)
    return { ok: false, reason: "Geçersiz adet" };
  if (!(await t.stockItem.findFirst({ where: { sku: input.sku } })))
    return { ok: false, reason: "Bilinmeyen SKU" };
  if (input.orderId && !(await t.order.findFirst({ where: { id: input.orderId } })))
    return { ok: false, reason: "Sipariş bulunamadı" };
  const r = await t.returnItem.create({
    data: {
      orderId: input.orderId ?? null,
      sku: input.sku,
      quantity: input.quantity,
      reason: input.reason?.slice(0, 200) ?? null,
    } as never,
  });
  await audit({
    actorUserId,
    tenantId,
    action: "return.created",
    entity: "ReturnItem",
    entityId: r.id,
  });
  return { ok: true, id: r.id };
}

/** Siparişte bu ürün için düşülen ilk parti (iade girişinde aynı partiye dönmek için) */
async function shippedLot(
  tx: Prisma.TransactionClient,
  tenantId: string,
  orderId: string,
  sku: string,
): Promise<LotRef | null> {
  const line = await tx.orderLine.findFirst({ where: { tenantId, orderId, sku } });
  const lots = Array.isArray(line?.lots) ? (line.lots as unknown as LotRef[]) : [];
  return lots[0] ?? null;
}

/** İade işleme: satılabilir → stoğa döner; yeniden paketlenecek → stoğa döner + not; hasarlı → hareket kaydı */
export async function processReturn(
  tenantId: string,
  returnId: string,
  condition: ReturnCondition,
  actorUserId: string,
): Promise<OpResult> {
  const t = forTenant(db(), tenantId);
  const r = await t.returnItem.findFirst({ where: { id: returnId } });
  if (!r) return { ok: false, reason: "İade bulunamadı" };
  if (r.status === "PROCESSED") return { ok: false, reason: "İade zaten işlendi" };
  if (r.status === "REQUESTED")
    return { ok: false, reason: "Paket henüz teslim alınmadı (önce 'Teslim alındı')" };
  await db().$transaction(async (tx) => {
    let returnLot: LotRef | null = null;
    if (condition !== "DAMAGED") {
      const item = await tx.stockItem.update({
        where: { tenantId_sku: { tenantId, sku: r.sku } },
        data: { quantity: { increment: r.quantity } },
      });
      // Sipariş biliniyorsa iade, gönderildiği partiye (ilk FEFO partisi) geri döner
      returnLot = r.orderId ? await shippedLot(tx, tenantId, r.orderId, r.sku) : null;
      await addToLots(tx, tenantId, r.sku, r.quantity, {
        lotNo: returnLot?.lotNo ?? null,
        expiresAt: returnLot?.expiresAt ? new Date(returnLot.expiresAt) : null,
        location: item.location,
        refId: r.id,
      });
    }
    await tx.stockMovement.create({
      data: {
        tenantId,
        sku: r.sku,
        delta: condition === "DAMAGED" ? 0 : r.quantity,
        reason: condition === "DAMAGED" ? "DAMAGE" : "RETURN",
        refId: r.id,
        lotNo: returnLot?.lotNo ?? null,
        note:
          condition === "DAMAGED"
            ? `${r.quantity} adet hasarlı iade, stoğa eklenmedi`
            : condition === "REPACK"
              ? "Yeniden paketlenecek"
              : null,
        actorUserId,
      },
    });
    await tx.returnItem.update({
      where: { id: r.id },
      data: { condition, status: "PROCESSED", processedAt: new Date() },
    });
    await emit(tx, "return.processed.v1", { returnId: r.id, sku: r.sku, condition }, { tenantId });
    // Siparişin tüm kalemleri iade alındıysa sipariş "İade edildi" olur
    if (r.orderId) {
      const order = await tx.order.findUnique({
        where: { id: r.orderId },
        include: { lines: true },
      });
      if (order && (order.status === "SHIPPED" || order.status === "DELIVERED")) {
        const done = await tx.returnItem.findMany({
          where: { orderId: order.id, status: "PROCESSED" },
        });
        const back = (sku: string) =>
          done.filter((x) => x.sku === sku).reduce((a, x) => a + x.quantity, 0);
        if (order.lines.every((l) => back(l.sku) >= l.quantity))
          await tx.order.update({
            where: { id: order.id },
            data: { status: "RETURNED", returnedAt: new Date() },
          });
      }
    }
  });
  await notifyTenant(tenantId, {
    type: "return",
    title: `İade işlendi: ${r.quantity}× ${r.sku}`,
    body:
      condition === "DAMAGED"
        ? "Ürün hasarlı geldi; stoğa eklenmedi."
        : "Ürün kontrol edildi ve stoğa geri eklendi.",
    href: "/panel/iadeler",
  });
  return { ok: true };
}

export function shipTo(enc: string): {
  name: string;
  street: string;
  zip: string;
  city: string;
  country: string;
} {
  return JSON.parse(decryptField(enc));
}
