import { afterAll, describe, expect, it } from "vitest";
import { encryptField } from "@avrupadasat/db/crypto";
import {
  channelStock,
  importChannelReturns,
  pushChannelStock,
  retryTrackingPushes,
  runChannelStock,
} from "./channel-sync";
import { db } from "./db";
import type { MarketplaceAdapter } from "./marketplace";

const run = `cs${Date.now()}`;

function capture(opts: { fail?: boolean } = {}) {
  const pushes: { sku: string; available: number }[][] = [];
  const tracking: string[] = [];
  const a: MarketplaceAdapter & {
    returns: Parameters<NonNullable<MarketplaceAdapter["fetchReturns"]>>;
  } = {
    channel: "AMAZON",
    returns: [null],
    async fetchOrders() {
      return [];
    },
    async pushTracking(id, _c, no) {
      if (opts.fail) throw new Error("429 Too Many Requests");
      tracking.push(`${id}:${no}`);
    },
    async pushStock(items) {
      if (opts.fail) throw new Error("429 Too Many Requests");
      pushes.push(items);
    },
  };
  return { a, pushes, tracking };
}

describe.skipIf(!process.env.DATABASE_URL)("pazaryeri senkronu", () => {
  const tenants: string[] = [];
  afterAll(async () => {
    await db().returnRequest.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().notification.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().tenant.deleteMany({ where: { id: { in: tenants } } });
  });

  async function setup(n: string) {
    const t = await db().tenant.create({ data: { name: `${run}-${n}`, slug: `${run}-${n}` } });
    tenants.push(t.id);
    await db().marketplaceConnection.create({
      data: { tenantId: t.id, channel: "AMAZON", mode: "mock", stockBufferUnits: 1 },
    });
    return t.id;
  }

  it("satılabilir stok: SKT'si geçmiş parti ve tampon düşülür; yalnız değişenler gönderilir", async () => {
    const T = await setup("a");
    const other = await setup("b");
    await db().stockItem.createMany({
      data: [
        { tenantId: T, sku: "ZEY-1", name: "Zeytinyağı", quantity: 10, reserved: 2 },
        { tenantId: T, sku: "SAB-1", name: "Sabun", quantity: 4, reserved: 0 },
        { tenantId: other, sku: "X-1", name: "Başka", quantity: 99 },
      ],
    });
    await db().stockLot.createMany({
      data: [
        { tenantId: T, sku: "ZEY-1", lotNo: "L1", quantity: 3, expiresAt: new Date("2020-01-01") },
        { tenantId: T, sku: "ZEY-1", lotNo: "L2", quantity: 7, expiresAt: new Date("2099-01-01") },
      ],
    });
    // Kiracı izolasyonu: yalnız kendi ürünleri
    expect((await channelStock(T, 1, null)).map((i) => i.sku).sort()).toEqual(["SAB-1", "ZEY-1"]);

    const c1 = capture();
    const r1 = await pushChannelStock(T, "AMAZON", c1.a);
    expect(r1).toEqual({ ok: true, pushed: 2 });
    const bySku = Object.fromEntries(c1.pushes.flat().map((i) => [i.sku, i.available]));
    expect(bySku).toEqual({ "ZEY-1": 10 - 2 - 3 - 1, "SAB-1": 3 });

    // Aynı gün ikinci çalıştırma: değişiklik yok → gönderim yok
    const c2 = capture();
    expect(await pushChannelStock(T, "AMAZON", c2.a)).toEqual({ ok: true, pushed: 0 });
    // Miktar değişince tetikleyici stockChangedAt'i günceller → yalnız o ürün
    await new Promise((r) => setTimeout(r, 20));
    await db().stockItem.update({
      where: { tenantId_sku: { tenantId: T, sku: "SAB-1" } },
      data: { quantity: 9 },
    });
    const c3 = capture();
    expect(await pushChannelStock(T, "AMAZON", c3.a)).toEqual({ ok: true, pushed: 1 });
    expect(c3.pushes.flat()).toEqual([{ sku: "SAB-1", available: 8 }]);
  });

  it("hata: üstel bekleme ve hata kaydı; bekleme dolmadan atlanır", async () => {
    const T = tenants[0]!;
    const bad = capture({ fail: true });
    await db().marketplaceConnection.updateMany({
      where: { tenantId: T },
      data: { lastFullStockPushAt: null },
    });
    expect(await pushChannelStock(T, "AMAZON", bad.a)).toMatchObject({ ok: false });
    expect(await pushChannelStock(T, "AMAZON", bad.a)).toMatchObject({ ok: false });
    const conn = await db().marketplaceConnection.findFirstOrThrow({ where: { tenantId: T } });
    expect(conn.failCount).toBe(2);
    expect(conn.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 25 * 60_000);
    expect(conn.stockPushError).toContain("429");
    const ran = await runChannelStock();
    expect(ran.some((r) => r.tenantId === T)).toBe(false);
  });

  it("takip bildirimi yeniden denenir; başarıda temizlenir", async () => {
    const T = tenants[0]!;
    const o = await db().order.create({
      data: {
        tenantId: T,
        channel: "AMAZON",
        externalId: `302-${run}`,
        status: "SHIPPED",
        shipToEnc: encryptField(
          JSON.stringify({ name: "A", street: "S 1", zip: "10115", city: "Berlin", country: "DE" }),
        ),
        orderedAt: new Date(),
        shippedAt: new Date(),
        carrier: "DHL",
        trackingNo: "00340434161234567890",
        trackingPushError: "500",
        trackingPushAttempts: 1,
        trackingNextAttemptAt: new Date(Date.now() - 1000),
      },
    });
    const bad = capture({ fail: true });
    await retryTrackingPushes(new Date(), async () => bad.a);
    let row = await db().order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row.trackingPushAttempts).toBe(2);
    expect(row.trackingPushedAt).toBeNull();
    await db().order.update({ where: { id: o.id }, data: { trackingNextAttemptAt: new Date(0) } });
    const ok = capture();
    expect(await retryTrackingPushes(new Date(), async () => ok.a)).toMatchObject({ pushed: 1 });
    expect(ok.tracking).toEqual([`302-${run}:00340434161234567890`]);
    row = await db().order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row).toMatchObject({ trackingPushError: null });
    expect(row.trackingPushedAt).not.toBeNull();
  });

  it("kanal iadesi siparişe bağlanır, ikinci kez aktarılmaz; bilinmeyen sipariş atlanır", async () => {
    const T = tenants[0]!;
    const o = await db().order.create({
      data: {
        tenantId: T,
        channel: "AMAZON",
        externalId: `302-R-${run}`,
        status: "SHIPPED",
        shipToEnc: encryptField("{}"),
        orderedAt: new Date(),
        shippedAt: new Date(),
        lines: { create: [{ tenantId: T, sku: "SAB-1", quantity: 2, priceCents: 500 }] },
      },
    });
    const c = capture();
    c.a.fetchReturns = async () => [
      {
        externalReturnId: `RET-${run}`,
        externalOrderId: o.externalId,
        requestedAt: new Date(),
        lines: [{ sku: "SAB-1", quantity: 1, reason: "DEFECTIVE" }],
      },
      {
        externalReturnId: `RET-X-${run}`,
        externalOrderId: "yok",
        requestedAt: new Date(),
        lines: [{ sku: "SAB-1", quantity: 1 }],
      },
    ];
    expect(await importChannelReturns(T, "AMAZON", c.a)).toEqual({ imported: 1, skipped: 1 });
    expect(await importChannelReturns(T, "AMAZON", c.a)).toEqual({ imported: 0, skipped: 1 });
    const req = await db().returnRequest.findFirstOrThrow({
      where: { tenantId: T, externalReturnId: `RET-${run}` },
      include: { items: true },
    });
    expect(req).toMatchObject({ source: "AMAZON", orderId: o.id });
    expect(req.items).toEqual([
      expect.objectContaining({
        sku: "SAB-1",
        quantity: 1,
        reasonCode: "DEFECTIVE",
        status: "REQUESTED",
      }),
    ]);
  });
});
