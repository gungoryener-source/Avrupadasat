/**
 * Pazaryeri senkronları (Faz 8): stok gönderimi, takip bildirimi yeniden denemesi, kanal iadeleri.
 * Kurallar core/channel-sync'te. Her iş kiracı kapsamlıdır ve bir kanalın hatası diğerlerini
 * durdurmaz; hata üstel beklemeyle yeniden denenir.
 */
import {
  backoffMs,
  sellableQty,
  STOCK_PUSH_BATCH,
  TRACKING_MAX_ATTEMPTS,
} from "@avrupadasat/core/channel-sync";
import { isReturnReason, rmaCode, type ReturnReasonCode } from "@avrupadasat/core/returns";
import { forTenant, type SalesChannel } from "@avrupadasat/db";
import { randomInt } from "node:crypto";
import { audit } from "./audit";
import { db } from "./db";
import type { MarketplaceAdapter } from "./marketplace";
import { notifyTenant } from "./notifications";
import { adapterFor } from "./orders";
import { registrationState } from "./panel";

const PUSHABLE: SalesChannel[] = ["AMAZON", "EBAY", "WEBSHOP"];
const dayStartUtc = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Kanala bildirilecek miktarlar (yalnız değişenler veya tamamı) */
export async function channelStock(
  tenantId: string,
  buffer: number,
  changedSince: Date | null,
  now = new Date(),
): Promise<{ sku: string; available: number }[]> {
  const t = forTenant(db(), tenantId);
  const items = await t.stockItem.findMany({
    where: changedSince ? { stockChangedAt: { gt: changedSince } } : {},
    select: { sku: true, quantity: true, reserved: true },
    orderBy: { sku: "asc" },
  });
  if (!items.length) return [];
  // SKT'si geçmiş partiler satılabilir değil (bugün dahil son gün geçerli)
  const expired = await t.stockLot.groupBy({
    by: ["sku"],
    where: {
      sku: { in: items.map((i) => i.sku) },
      expiresAt: { lt: dayStartUtc(now) },
      quantity: { gt: 0 },
    },
    _sum: { quantity: true },
  });
  const exp = new Map(expired.map((e) => [e.sku, e._sum.quantity ?? 0]));
  return items.map((i) => ({
    sku: i.sku,
    available: sellableQty({
      quantity: i.quantity,
      reserved: i.reserved,
      expiredQty: exp.get(i.sku) ?? 0,
      buffer,
    }),
  }));
}

/**
 * Tek bağlantı için stok gönderimi. Günde bir kez tamamı (SKT günlük değişir), aradaki
 * çalıştırmalarda yalnız değişenler gönderilir; parçalar halinde (STOCK_PUSH_BATCH).
 */
export async function pushChannelStock(
  tenantId: string,
  channel: SalesChannel,
  adapter?: MarketplaceAdapter,
  now = new Date(),
): Promise<{ ok: true; pushed: number } | { ok: false; reason: string }> {
  const t = forTenant(db(), tenantId);
  const conn = await t.marketplaceConnection.findFirst({ where: { channel } });
  if (!conn || conn.status !== "ACTIVE") return { ok: false, reason: "Kanal bağlı değil" };
  if (!conn.stockSyncEnabled) return { ok: false, reason: "Stok senkronu kapalı" };
  if ((await registrationState(tenantId)).salesLocked)
    return { ok: false, reason: "Satış kilitli" };
  const full = !conn.lastFullStockPushAt || conn.lastFullStockPushAt < dayStartUtc(now);
  const items = await channelStock(
    tenantId,
    conn.stockBufferUnits,
    full ? null : conn.lastStockPushAt,
    now,
  );
  const a = adapter ?? (await adapterFor(tenantId, channel, conn.mode, conn.credentialsEnc));
  try {
    for (let i = 0; i < items.length; i += STOCK_PUSH_BATCH)
      await a.pushStock(items.slice(i, i + STOCK_PUSH_BATCH));
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await t.marketplaceConnection.update({
      where: { id: conn.id },
      data: {
        stockPushError: msg,
        failCount: conn.failCount + 1,
        nextAttemptAt: new Date(now.getTime() + backoffMs(conn.failCount + 1)),
      },
    });
    if (conn.stockPushError !== msg)
      await notifyTenant(tenantId, {
        type: "marketplace",
        title: "Pazaryeri stok güncellemesi başarısız",
        body: msg,
        href: "/panel/pazaryerleri",
        email: true,
      });
    return { ok: false, reason: msg };
  }
  await t.marketplaceConnection.update({
    where: { id: conn.id },
    data: {
      lastStockPushAt: now,
      ...(full ? { lastFullStockPushAt: now } : {}),
      stockPushError: null,
    },
  });
  return { ok: true, pushed: items.length };
}

/** Bekleme süresi dolmuş tüm aktif bağlantılar için stok gönderimi (cron "sync") */
export async function runChannelStock(now = new Date()) {
  const conns = await db().marketplaceConnection.findMany({
    where: {
      status: "ACTIVE",
      stockSyncEnabled: true,
      channel: { in: PUSHABLE },
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    select: { tenantId: true, channel: true },
  });
  const out = [];
  for (const c of conns)
    out.push({
      ...c,
      ...(await pushChannelStock(c.tenantId, c.channel, undefined, now).catch((e: unknown) => ({
        ok: false as const,
        reason: (e as Error).message.slice(0, 200),
      }))),
    });
  return out;
}

/** Başarısız takip bildirimlerini yeniden dener (üstel bekleme, en fazla 8 deneme) */
export async function retryTrackingPushes(
  now = new Date(),
  adapterOf?: (tenantId: string, channel: SalesChannel) => Promise<MarketplaceAdapter>,
) {
  const due = await db().order.findMany({
    where: {
      trackingPushError: { not: null },
      trackingPushedAt: null,
      trackingNo: { not: null },
      trackingPushAttempts: { lt: TRACKING_MAX_ATTEMPTS },
      OR: [{ trackingNextAttemptAt: null }, { trackingNextAttemptAt: { lte: now } }],
    },
    include: { lines: true },
    take: 200,
  });
  let pushed = 0;
  let failed = 0;
  for (const o of due) {
    const conn = await db().marketplaceConnection.findFirst({
      where: { tenantId: o.tenantId, channel: o.channel },
    });
    if (!conn) continue;
    try {
      const a = adapterOf
        ? await adapterOf(o.tenantId, o.channel)
        : await adapterFor(o.tenantId, o.channel, conn.mode, conn.credentialsEnc);
      await a.pushTracking(
        o.externalId,
        o.carrier ?? "",
        o.trackingNo!,
        o.lines.map((l) => ({ externalLineId: l.externalLineId, quantity: l.quantity })),
      );
      await db().order.update({
        where: { id: o.id },
        data: { trackingPushedAt: now, trackingPushError: null, trackingNextAttemptAt: null },
      });
      pushed++;
    } catch (e) {
      const attempts = o.trackingPushAttempts + 1;
      await db().order.update({
        where: { id: o.id },
        data: {
          trackingPushError: (e as Error).message.slice(0, 300),
          trackingPushAttempts: attempts,
          trackingNextAttemptAt: new Date(now.getTime() + backoffMs(attempts)),
        },
      });
      // Son denemede ekibe ve müşteriye haber ver: elle girilmeli
      if (attempts >= TRACKING_MAX_ATTEMPTS)
        await notifyTenant(o.tenantId, {
          type: "marketplace",
          title: `Takip numarası kanala bildirilemedi: ${o.externalId}`,
          body: "Pazaryeri panelinden elle girin; aksi halde geç gönderim sayılabilir.",
          href: "/panel/siparisler",
          email: true,
        });
      failed++;
    }
  }
  return { pushed, failed };
}

/**
 * Kanal iadelerini içe aktarır: siparişe bağlanır, "talep edildi" iade olarak depoya düşer.
 * Aynı kanal iade kimliği ikinci kez aktarılmaz; bilinmeyen sipariş veya SKU atlanır.
 */
export async function importChannelReturns(
  tenantId: string,
  channel: SalesChannel,
  adapter?: MarketplaceAdapter,
  now = new Date(),
): Promise<{ imported: number; skipped: number }> {
  const t = forTenant(db(), tenantId);
  const conn = await t.marketplaceConnection.findFirst({ where: { channel } });
  if (!conn) return { imported: 0, skipped: 0 };
  const a = adapter ?? (await adapterFor(tenantId, channel, conn.mode, conn.credentialsEnc));
  if (!a.fetchReturns) return { imported: 0, skipped: 0 };
  const list = await a.fetchReturns(conn.lastReturnsSyncAt);
  let imported = 0;
  let skipped = 0;
  for (const r of list) {
    const exists = await db().returnRequest.findFirst({
      where: { tenantId, source: channel, externalReturnId: r.externalReturnId },
    });
    if (exists) continue;
    const order = await t.order.findFirst({
      where: { channel, externalId: r.externalOrderId },
      include: { lines: true },
    });
    const lines = r.lines.filter(
      (l) =>
        l.quantity > 0 && order?.lines.some((ol) => ol.sku === l.sku && ol.quantity >= l.quantity),
    );
    if (!order || !lines.length) {
      skipped++;
      continue;
    }
    await db().$transaction(async (tx) => {
      const req = await tx.returnRequest.create({
        data: {
          tenantId,
          orderId: order.id,
          rmaCode: rmaCode(randomInt),
          source: channel,
          externalReturnId: r.externalReturnId,
          comment: `${channel} iade talebi ${r.externalReturnId}`,
          createdAt: r.requestedAt,
        },
      });
      await tx.returnItem.createMany({
        data: lines.map((l) => ({
          tenantId,
          orderId: order.id,
          requestId: req.id,
          sku: l.sku,
          quantity: l.quantity,
          reasonCode: (l.reason && isReturnReason(l.reason)
            ? l.reason
            : "OTHER") as ReturnReasonCode,
          reason: l.reason && !isReturnReason(l.reason) ? l.reason.slice(0, 200) : null,
          status: "REQUESTED",
        })),
      });
      await audit(
        {
          actorUserId: null,
          tenantId,
          action: "return.created",
          entity: "ReturnRequest",
          entityId: req.id,
          meta: { source: channel },
        },
        tx,
      );
    });
    imported++;
  }
  await t.marketplaceConnection.update({
    where: { id: conn.id },
    data: { lastReturnsSyncAt: now },
  });
  return { imported, skipped };
}
