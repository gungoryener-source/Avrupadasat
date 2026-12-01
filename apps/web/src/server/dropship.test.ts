import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db";
import {
  createSupplier,
  remindOverdueDropship,
  setProductFulfillment,
  shipDropship,
  supplierPortal,
} from "./dropship";
import type { MarketplaceAdapter } from "./marketplace";
import { shipOrder, syncOrders } from "./orders";

const run = `ds${Date.now()}`;

function fakeAdapter(orders: Awaited<ReturnType<MarketplaceAdapter["fetchOrders"]>>) {
  const tracking: string[] = [];
  const a: MarketplaceAdapter = {
    channel: "AMAZON",
    async fetchOrders() {
      return orders;
    },
    async pushTracking(id, c, no, lines) {
      tracking.push(`${id}|${c}|${no}|${lines?.length ?? 0}`);
    },
    async pushStock() {},
  };
  return { a, tracking };
}
const buyer = {
  name: "Anna Schmidt",
  street: "Musterstr. 1",
  zip: "10115",
  city: "Berlin",
  country: "DE",
};

describe.skipIf(!process.env.DATABASE_URL)("dropshipping", () => {
  const tenants: string[] = [];
  afterAll(async () => {
    await db().dropshipOrder.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().supplier.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().tenant.deleteMany({ where: { id: { in: tenants } } });
    await db().user.deleteMany({ where: { email: `${run}@ornek.de` } });
  });

  it("karışık sipariş: depo satırı ayrılır, dropship satırı tedarikçiye PO olur; portal ve gönderim", async () => {
    const actor = (await db().user.create({ data: { email: `${run}@ornek.de`, name: "S" } })).id;
    const T = (await db().tenant.create({ data: { name: `${run}-a`, slug: `${run}-a` } })).id;
    const X = (await db().tenant.create({ data: { name: `${run}-b`, slug: `${run}-b` } })).id;
    tenants.push(T, X);
    await db().marketplaceConnection.create({ data: { tenantId: T, channel: "AMAZON" } });
    await db().stockItem.createMany({
      data: [
        { tenantId: T, sku: "DEPO-1", name: "Havlu", quantity: 10 },
        { tenantId: T, sku: "DS-1", name: "Halı", quantity: 0 },
        { tenantId: T, sku: "DS-2", name: "Kilim", quantity: 0 },
      ],
    });
    const sup = await createSupplier(
      T,
      { name: "Uşak Halı", email: "siparis@usak.test", country: "TR", leadTimeDays: 2 },
      actor,
    );
    const other = await createSupplier(
      X,
      { name: "Başka", email: "b@b.test", country: "TR", leadTimeDays: 2 },
      actor,
    );
    expect(sup.ok && other.ok).toBe(true);
    if (!sup.ok || !other.ok) return;
    // Başka firmanın tedarikçisi seçilemez (kiracı kapsamı)
    const ds1 = await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku: "DS-1" } });
    expect(await setProductFulfillment(T, ds1.id, "DROPSHIP", other.id, null, actor)).toEqual({
      ok: false,
      error: "Tedarikçi bulunamadı",
    });
    for (const sku of ["DS-1", "DS-2"]) {
      const it = await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku } });
      expect(await setProductFulfillment(T, it.id, "DROPSHIP", sup.id, `U-${sku}`, actor)).toEqual({
        ok: true,
      });
    }

    const { a, tracking } = fakeAdapter([
      {
        externalId: `302-MIX-${run}`,
        orderedAt: new Date(),
        buyer,
        lines: [
          { sku: "DEPO-1", quantity: 2, priceCents: 1000, externalLineId: "L1" },
          { sku: "DS-1", quantity: 1, priceCents: 9000, externalLineId: "L2" },
        ],
      },
      {
        externalId: `302-DS-${run}`,
        orderedAt: new Date(),
        buyer,
        lines: [{ sku: "DS-2", quantity: 1, priceCents: 20_000, externalLineId: "L3" }],
      },
    ]);
    expect(await syncOrders(T, "AMAZON", a)).toMatchObject({ ok: true, imported: 2, held: 0 });
    const depo = await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku: "DEPO-1" } });
    expect(depo.reserved).toBe(2);
    const mix = await db().order.findFirstOrThrow({
      where: { tenantId: T, externalId: `302-MIX-${run}` },
    });
    const dsOnly = await db().order.findFirstOrThrow({
      where: { tenantId: T, externalId: `302-DS-${run}` },
    });
    expect(mix.status).toBe("ALLOCATED");
    expect(await db().workOrder.count({ where: { orderId: mix.id } })).toBe(1);
    expect(await db().workOrder.count({ where: { orderId: dsOnly.id } })).toBe(0);
    const pos = await db().dropshipOrder.findMany({
      where: { tenantId: T },
      orderBy: { valueCents: "asc" },
    });
    expect(pos.map((p) => p.valueCents)).toEqual([9000, 20_000]);
    expect(
      await db().outboxEvent.count({
        where: { type: "dropship.created.v1", tenantId: T },
      }),
    ).toBe(2);

    // Portal: yalnız bu tedarikçinin siparişleri, açık siparişte alıcı adresi
    const portal = await supplierPortal(sup.token);
    expect(portal?.orders).toHaveLength(2);
    expect(portal?.orders[0]?.shipTo?.city).toBe("Berlin");
    expect(portal?.orders.find((o) => o.valueCents === 9000)?.lines[0]).toMatchObject({
      supplierSku: "U-DS-1",
    });
    expect(await supplierPortal("yanlis")).toBeNull();
    // Başka tedarikçinin token'ıyla bu PO kapatılamaz
    expect(await shipDropship(other.token, pos[0]!.id, "UPS", "1Z999AA10123456784", a)).toEqual({
      ok: false,
      error: "Sipariş bulunamadı veya zaten gönderildi",
    });
    expect((await shipDropship(sup.token, pos[0]!.id, "UPS", "kısa", a)).ok).toBe(false);

    // Karışık sipariş: depo kargoladığında yalnız depo satırı düşülür ve bildirilir
    expect(await shipOrder(T, mix.id, "DHL", "00340434161234567890", actor, a)).toEqual({
      ok: true,
    });
    expect(
      (await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku: "DEPO-1" } })).quantity,
    ).toBe(8);
    expect(tracking.at(-1)).toBe(`302-MIX-${run}|DHL|00340434161234567890|1`);
    // Tamamı dropship sipariş depodan kargolanamaz
    expect(await shipOrder(T, dsOnly.id, "DHL", "00340434161234567891", actor, a)).toEqual({
      ok: false,
      reason: "Bu siparişin tüm ürünleri tedarikçiden gönderilir",
    });

    // Tedarikçi gönderir: takip kanala gider; tamamı dropship sipariş Kargolandı olur
    const poDs = pos.find((p) => p.orderId === dsOnly.id)!;
    expect(await shipDropship(sup.token, poDs.id, "UPS", "1Z999AA10123456784", a)).toEqual({
      ok: true,
    });
    expect(tracking.at(-1)).toBe(`302-DS-${run}|UPS|1Z999AA10123456784|1`);
    expect(await db().order.findUniqueOrThrow({ where: { id: dsOnly.id } })).toMatchObject({
      status: "SHIPPED",
      trackingNo: "1Z999AA10123456784",
    });
    expect(
      (await db().dropshipOrder.findUniqueOrThrow({ where: { id: poDs.id } })).trackingPushedAt,
    ).not.toBeNull();
    expect(await shipDropship(sup.token, poDs.id, "UPS", "1Z999AA10123456784", a)).toMatchObject({
      ok: false,
    });

    // Gecikme hatırlatması: bir kez
    await db().dropshipOrder.update({
      where: { id: pos.find((p) => p.orderId === mix.id)!.id },
      data: { dueBy: new Date(Date.now() - 1000) },
    });
    expect(await remindOverdueDropship()).toBeGreaterThanOrEqual(1);
    const again = await db().dropshipOrder.findMany({
      where: { tenantId: T, status: "OPEN", remindedAt: null, dueBy: { lt: new Date() } },
    });
    expect(again).toHaveLength(0);
  });
});
