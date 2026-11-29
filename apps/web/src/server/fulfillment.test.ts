import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@avrupadasat/core/roles";
import { db } from "./db";
import {
  bulkPack,
  deliveryNotesFile,
  labelAndShip,
  orderProfits,
  pickList,
  pickListFile,
  pickState,
} from "./fulfillment";
import { addToLots } from "./lots";
import { createManualOrder } from "./orders";

const run = `ful${Date.now()}`;
let T: string, O: string, ops: Actor, partner: Actor, client: Actor;
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const addr = {
  name: "Max Muster",
  street: "Hauptstr. 1",
  zip: "10115",
  city: "Berlin",
  country: "DE",
};

describe.skipIf(!process.env.DATABASE_URL)(
  "sipariş operasyonu: etiket, toplama, Lieferschein, kâr",
  () => {
    beforeAll(async () => {
      T = (
        await db().tenant.create({
          data: { name: "F", slug: `${run}-t`, commissionBps: { MANUAL: 1000 } },
        })
      ).id;
      O = (await db().tenant.create({ data: { name: "O", slug: `${run}-o` } })).id;
      // Satış kilidi kalksın: kayıt adımı yok → registrationState kilitsiz kabul eder
      const o = await db().user.create({
        data: { email: `${run}-ops@t.local`, name: "Ops", staffRole: "OPS" },
      });
      const p = await db().user.create({
        data: { email: `${run}-p@t.local`, name: "Ortak", staffRole: "PARTNER" },
      });
      ops = { userId: o.id, role: "OPS", tenantId: null };
      partner = { userId: p.id, role: "PARTNER", tenantId: null, partnerTenantIds: [O] };
      client = { userId: o.id, role: "CLIENT_OWNER", tenantId: T };
      await db().stockItem.createMany({
        data: [
          {
            tenantId: T,
            sku: "LOK",
            name: "Lokum",
            category: "gida",
            location: "A-01",
            quantity: 10,
            grossWeightG: 500,
            costCents: 300,
          },
          {
            tenantId: T,
            sku: "HAV",
            name: "Havlu",
            location: "B-01",
            quantity: 5,
            costCents: null,
          },
        ],
      });
      await db().$transaction(async (tx) => {
        await addToLots(tx, T, "LOK", 2, {
          lotNo: "OLD",
          expiresAt: d("2020-01-01"),
          location: "A-01",
        });
        await addToLots(tx, T, "LOK", 3, {
          lotNo: "SOON",
          expiresAt: d("2030-01-01"),
          location: "A-02",
        });
        await addToLots(tx, T, "LOK", 5, {
          lotNo: "LATE",
          expiresAt: d("2031-01-01"),
          location: "A-01",
        });
        await addToLots(tx, T, "HAV", 5, { location: "B-01" });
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

    let lokOrder: string, havOrder: string;

    it("elle/B2B sipariş: bilinmeyen ürün reddedilir; stok yetmezse beklemede", async () => {
      expect(
        await createManualOrder(
          T,
          { ...addr, lines: [{ sku: "YOK", quantity: 1, priceCents: 0 }] },
          ops.userId,
        ),
      ).toMatchObject({ ok: false, reason: expect.stringMatching(/Katalogda olmayan/) });
      expect(
        await createManualOrder(
          T,
          { ...addr, zip: "!", lines: [{ sku: "LOK", quantity: 1, priceCents: 0 }] },
          ops.userId,
        ),
      ).toMatchObject({ ok: false, fieldErrors: { zip: expect.any(String) } });
      const a = await createManualOrder(
        T,
        {
          ...addr,
          buyerCompany: "Muster GmbH",
          buyerReference: "PO-77",
          lines: [
            { sku: "LOK", quantity: 4, priceCents: 1000 },
            { sku: "LOK", quantity: 0 + 1, priceCents: 1000 },
          ],
        },
        ops.userId,
      );
      if (!a.ok) throw new Error(a.reason);
      expect(a.held).toBe(false);
      lokOrder = a.orderId;
      const o = await db().order.findUniqueOrThrow({
        where: { id: lokOrder },
        include: { lines: true },
      });
      expect(o).toMatchObject({
        status: "ALLOCATED",
        buyerCompany: "Muster GmbH",
        itemsCents: 5000,
      });
      expect(o.lines).toHaveLength(1);
      const b = await createManualOrder(
        T,
        { ...addr, lines: [{ sku: "HAV", quantity: 2, priceCents: 900 }] },
        ops.userId,
      );
      if (!b.ok) throw new Error(b.reason);
      havOrder = b.orderId;
      const held = await createManualOrder(
        T,
        { ...addr, lines: [{ sku: "HAV", quantity: 99, priceCents: 1 }] },
        ops.userId,
      );
      expect(held).toMatchObject({ ok: true, held: true });
    });

    it("toplama listesi FEFO önerir, SKT'si geçmişi önermez ve uyarır; yetkisiz göremez", async () => {
      const pl = await pickList(ops, [lokOrder, havOrder]);
      expect(pl.orders).toBe(2);
      const lok = pl.rows.filter((r) => r.sku === "LOK").map((r) => [r.lotNo, r.qty, r.location]);
      expect(lok).toEqual([
        ["LATE", 2, "A-01"],
        ["SOON", 3, "A-02"],
      ]);
      expect(pl.warnings).toEqual([]);
      // Raf sırası: A-01, A-02, B-01
      expect(pl.rows.map((r) => r.location)).toEqual(["A-01", "A-02", "B-01"]);
      expect((await pickList(partner, [lokOrder])).orders).toBe(0);
      expect((await pickList(client, [lokOrder])).orders).toBe(0);
      const pdf = await pickListFile(ops, [lokOrder]);
      expect(Buffer.from(pdf!).subarray(0, 4).toString()).toBe("%PDF");
      expect(await pickListFile(partner, [lokOrder])).toBeNull();
      const ps = await pickState(ops, lokOrder);
      expect(ps?.lines[0]).toMatchObject({ sku: "LOK", qty: 5, location: "A-01" });
      expect(ps?.lines[0]!.codes).toContain("LOK");
    });

    it("etiket: ağırlık eksikse durur; varsa taşıyıcı kurala göre seçilir, kargolanır", async () => {
      expect(await labelAndShip(ops, havOrder)).toMatchObject({
        ok: false,
        reason: expect.stringMatching(/brüt ağırlık eksik: HAV/),
      });
      expect(await labelAndShip(partner, lokOrder)).toMatchObject({ ok: false });
      const r = await labelAndShip(ops, lokOrder);
      expect(r).toMatchObject({ ok: true });
      const o = await db().order.findUniqueOrThrow({
        where: { id: lokOrder },
        include: { lines: true },
      });
      // 5 × 500 g = 2,5 kg, DE → DHL
      expect(o).toMatchObject({
        status: "SHIPPED",
        carrier: "DHL",
        weightG: 2500,
        shippingCostCents: 590,
      });
      expect(o.trackingNo).toMatch(/^00340434\d{12}$/);
      expect(o.labelKey).toBeTruthy();
      expect((o.lines[0]!.lots as { lotNo: string }[]).map((l) => l.lotNo)).toEqual([
        "SOON",
        "LATE",
      ]);
    });

    it("Lieferschein kargolanan siparişte gerçek partiyi yazar; toplu paketleme", async () => {
      const pdf = await deliveryNotesFile(ops, [lokOrder, havOrder]);
      expect(Buffer.from(pdf!).subarray(0, 4).toString()).toBe("%PDF");
      expect(await deliveryNotesFile(partner, [lokOrder])).toBeNull();
      const packed = await bulkPack(ops, [havOrder, lokOrder]);
      expect(packed.find((p) => p.id === havOrder)).toMatchObject({ ok: true });
      expect(packed.find((p) => p.id === lokOrder)).toMatchObject({ ok: false });
    });

    it("sipariş kârı: komisyon, maliyet, hizmet ve kargo; maliyet eksikse kâr yok", async () => {
      const orders = await db().order.findMany({
        where: { id: { in: [lokOrder, havOrder] } },
        include: { lines: true },
      });
      const p = await orderProfits(T, orders);
      const lok = p.get(lokOrder)!;
      // 50 € − %10 komisyon (5 €) − 5×3 € maliyet − pick&pack 2,10 € − DHL 5,90 €
      expect(lok).toMatchObject({
        commissionCents: 500,
        productCostCents: 1500,
        fulfillmentCents: 210,
        shippingCents: 590,
      });
      expect(lok.netCents).toBe(5000 - 500 - 1500 - 210 - 590);
      expect(p.get(havOrder)!.netCents).toBeNull();
    });
  },
);
