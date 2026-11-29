import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@avrupadasat/core/roles";
import { db } from "./db";
import { processReturn, shipOrder } from "./orders";
import { receiveLotGaps, receiveShipment } from "./shipments";
import { adjustStock, setLocation } from "./stock";
import {
  cancelStocktake,
  completeStocktake,
  countScan,
  openStocktake,
  setCount,
  stocktakeState,
} from "./stocktake";

const run = `lot${Date.now()}`;
let T: string, O: string, ops: Actor, owner: Actor, partner: Actor;
const d = (s: string) => new Date(`${s}T00:00:00Z`);

/** Değişmez: ürün toplamı = parti toplamı */
async function invariant(sku: string) {
  const item = await db().stockItem.findUniqueOrThrow({
    where: { tenantId_sku: { tenantId: T, sku } },
  });
  const lots = await db().stockLot.aggregate({
    where: { tenantId: T, sku },
    _sum: { quantity: true },
  });
  expect(lots._sum.quantity ?? 0).toBe(item.quantity);
  return item;
}

async function shipment(
  ref: string,
  lines: { sku: string; quantity: number; lotNo?: string; expiresAt?: Date }[],
) {
  const sh = await db().shipment.create({ data: { tenantId: T, reference: `${run}-${ref}` } });
  await db().asnLine.createMany({
    data: lines.map((l) => ({ tenantId: T, shipmentId: sh.id, ...l })),
  });
  return sh.id;
}

describe.skipIf(!process.env.DATABASE_URL)("parti, SKT, FEFO ve envanter sayımı", () => {
  beforeAll(async () => {
    T = (await db().tenant.create({ data: { name: "L", slug: `${run}-t` } })).id;
    O = (await db().tenant.create({ data: { name: "O", slug: `${run}-o` } })).id;
    const o = await db().user.create({
      data: { email: `${run}-ops@t.local`, name: "Ops", staffRole: "OPS" },
    });
    const c = await db().user.create({ data: { email: `${run}-c@t.local`, name: "Sahip" } });
    const p = await db().user.create({
      data: { email: `${run}-p@t.local`, name: "Depo ortağı", staffRole: "PARTNER" },
    });
    ops = { userId: o.id, role: "OPS", tenantId: null };
    owner = { userId: c.id, role: "CLIENT_OWNER", tenantId: T };
    // Depo ortağı yalnız O firmasına atanmış: T'nin sayımına erişemez
    partner = { userId: p.id, role: "PARTNER", tenantId: null, partnerTenantIds: [O] };
    await db().stockItem.createMany({
      data: [
        { tenantId: T, sku: "GIDA", name: "Lokum", category: "gida", location: "A-01-01" },
        { tenantId: T, sku: "TEKS", name: "Havlu", category: "tekstil", location: "B-01-01" },
      ],
    });
  });
  afterAll(async () => {
    const ids = { in: [T, O] };
    await db().stockLot.deleteMany({ where: { tenantId: ids } });
    await db().stockMovement.deleteMany({ where: { tenantId: ids } });
    await db().auditLog.deleteMany({ where: { tenantId: ids } });
    await db().outboxEvent.deleteMany({ where: { tenantId: ids } });
    await db().tenant.deleteMany({ where: { id: ids } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("gıdada parti/SKT olmadan mal kabul yapılmaz; tekstilde gerekmez", async () => {
    const s1 = await shipment("S1", [
      { sku: "GIDA", quantity: 5 },
      { sku: "TEKS", quantity: 4 },
    ]);
    const counts = [
      { sku: "GIDA", receivedQty: 5, damagedQty: 0 },
      { sku: "TEKS", receivedQty: 4, damagedQty: 0 },
    ];
    expect(await receiveLotGaps(T, s1, counts)).toEqual(["GIDA"]);
    await expect(receiveShipment(T, s1, counts, ops.userId)).rejects.toThrow(/Parti no ve SKT/);
    await receiveShipment(
      T,
      s1,
      [{ ...counts[0]!, lotNo: "L-LATE", expiresAt: d("2030-06-01") }, counts[1]!],
      ops.userId,
    );
    const lot = await db().stockLot.findFirstOrThrow({ where: { tenantId: T, sku: "GIDA" } });
    expect(lot).toMatchObject({ lotNo: "L-LATE", location: "A-01-01", quantity: 5 });
    await invariant("GIDA");
    await invariant("TEKS");
  });

  it("ASN'de bildirilen parti kullanılır; aynı parti üst üste eklenir", async () => {
    const s2 = await shipment("S2", [
      { sku: "GIDA", quantity: 3, lotNo: "L-SOON", expiresAt: d("2030-01-15") },
    ]);
    await receiveShipment(T, s2, [{ sku: "GIDA", receivedQty: 3, damagedQty: 0 }], ops.userId);
    expect(await db().stockLot.count({ where: { tenantId: T, sku: "GIDA" } })).toBe(2);
    expect((await invariant("GIDA")).quantity).toBe(8);
  });

  it("kargolama FEFO ile düşer, partiler satıra yazılır; iade aynı partiye döner", async () => {
    await db().stockItem.update({
      where: { tenantId_sku: { tenantId: T, sku: "GIDA" } },
      data: { reserved: 4 },
    });
    const order = await db().order.create({
      data: {
        tenantId: T,
        channel: "MANUAL",
        externalId: `${run}-1`,
        status: "ALLOCATED",
        shipToEnc: "x",
        orderedAt: new Date(),
        lines: { create: { tenantId: T, sku: "GIDA", quantity: 4 } },
      },
    });
    expect((await shipOrder(T, order.id, "DHL", "TRACK12345", ops.userId)).ok).toBe(true);
    const line = await db().orderLine.findFirstOrThrow({ where: { orderId: order.id } });
    expect((line.lots as { lotNo: string; qty: number }[]).map((l) => [l.lotNo, l.qty])).toEqual([
      ["L-SOON", 3],
      ["L-LATE", 1],
    ]);
    // Boşalan parti silinir
    expect(await db().stockLot.findFirst({ where: { tenantId: T, lotNo: "L-SOON" } })).toBeNull();
    await invariant("GIDA");
    const ret = await db().returnItem.create({
      data: { tenantId: T, orderId: order.id, sku: "GIDA", quantity: 1 },
    });
    expect((await processReturn(T, ret.id, "SELLABLE", ops.userId)).ok).toBe(true);
    const back = await db().stockLot.findFirstOrThrow({ where: { tenantId: T, lotNo: "L-SOON" } });
    expect(back).toMatchObject({ quantity: 1, expiresAt: d("2030-01-15") });
    expect((await invariant("GIDA")).quantity).toBe(5);
  });

  it("düzeltme: gıdada girişte parti zorunlu; çıkış seçilen partiden; raf değişince partiler taşınır", async () => {
    expect(
      await adjustStock(ops, T, { sku: "GIDA", delta: 2, note: "numune iadesi" }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/parti no ve SKT/) });
    expect(
      (
        await adjustStock(ops, T, {
          sku: "GIDA",
          delta: 2,
          note: "numune iadesi",
          lotNo: "l-new",
          expiresAt: "01.03.2031",
        })
      ).ok,
    ).toBe(true);
    const late = await db().stockLot.findFirstOrThrow({ where: { tenantId: T, lotNo: "L-LATE" } });
    expect(
      (await adjustStock(ops, T, { sku: "GIDA", delta: -1, note: "hasar", lotId: late.id })).ok,
    ).toBe(true);
    expect((await db().stockLot.findUniqueOrThrow({ where: { id: late.id } })).quantity).toBe(3);
    expect((await setLocation(ops, T, "GIDA", "c-02-02")).ok).toBe(true);
    expect(
      await db().stockLot.count({
        where: { tenantId: T, sku: "GIDA", NOT: { location: "C-02-02" } },
      }),
    ).toBe(0);
    await invariant("GIDA");
  });

  it("envanter sayımı: raf + ürün okutma, parti seçimi, fark stoğa işlenir; yetkisiz erişemez", async () => {
    expect(await openStocktake(owner, T, "")).toMatchObject({ ok: false });
    expect(await openStocktake(partner, T, "")).toMatchObject({ ok: false });
    const r = await openStocktake(ops, T, "C-02");
    if (!r.ok) throw new Error(r.error);
    expect(await openStocktake(ops, T, "")).toMatchObject({ ok: false });
    expect(await stocktakeState(partner, r.id)).toBeNull();
    const st = (await stocktakeState(ops, r.id))!;
    // C-02 rafında yalnız GIDA partileri (TEKS B-01'de)
    expect(new Set(st.lines.map((l) => l.sku))).toEqual(new Set(["GIDA"]));
    const shelf = await countScan(ops, r.id, "RAFC-02-02", null, 1);
    expect(shelf).toMatchObject({ ok: true, kind: "shelf", location: "C-02-02" });
    const item = await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku: "GIDA" } });
    const ask = await countScan(ops, r.id, item.labelCode, "C-02-02", 1);
    expect(ask).toMatchObject({ ok: false, kind: "choose_lot" });
    const lateLine = st.lines.find((l) => l.lotNo === "L-LATE")!;
    expect(await countScan(ops, r.id, item.labelCode, "C-02-02", 2, lateLine.id)).toMatchObject({
      ok: true,
      kind: "counted",
    });
    // Elle: L-NEW partisi 2 bekleniyor, 2 sayıldı; L-SOON sayılmadı
    const newLine = st.lines.find((l) => l.lotNo === "L-NEW")!;
    expect((await setCount(ops, r.id, newLine.id, 2)).ok).toBe(true);
    expect(await completeStocktake(ops, r.id, false)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/sayılmadı/),
    });
    const before = (await invariant("GIDA")).quantity;
    const done = await completeStocktake(ops, r.id, true);
    expect(done).toMatchObject({ ok: true, adjusted: 2 });
    // L-LATE 3→2 (−1), L-SOON 1→0 (−1)
    expect((await invariant("GIDA")).quantity).toBe(before - 2);
    expect(await db().stockLot.findFirst({ where: { tenantId: T, lotNo: "L-SOON" } })).toBeNull();
    expect(await cancelStocktake(ops, r.id)).toMatchObject({ ok: false });
  });

  it("sayım sonucu ayrılmış miktarın altına düşemez", async () => {
    await db().stockItem.update({
      where: { tenantId_sku: { tenantId: T, sku: "TEKS" } },
      data: { reserved: 3 },
    });
    const r = await openStocktake(ops, T, "B-01");
    if (!r.ok) throw new Error(r.error);
    const st = (await stocktakeState(ops, r.id))!;
    await setCount(ops, r.id, st.lines[0]!.id, 1);
    expect(await completeStocktake(ops, r.id, true)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/ayrılmış/),
    });
    expect((await cancelStocktake(ops, r.id)).ok).toBe(true);
  });
});
