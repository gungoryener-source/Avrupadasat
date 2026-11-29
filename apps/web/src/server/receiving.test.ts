import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@avrupadasat/core/roles";
import { db } from "./db";
import { completeCounted, putaway, receivingState, scanReceive, setLineCount } from "./receiving";
import { importCatalog } from "./shipments";
import { updateProduct } from "./stock";

const run = `rcv${Date.now()}`;
let T: string, O: string, shipmentId: string;
let ops: Actor, owner: Actor;

describe.skipIf(!process.env.DATABASE_URL)(
  "okutarak mal kabul, raf zorunluluğu, ürün kartı",
  () => {
    beforeAll(async () => {
      T = (await db().tenant.create({ data: { name: "R", slug: `${run}-t` } })).id;
      O = (await db().tenant.create({ data: { name: "O", slug: `${run}-o` } })).id;
      const o = await db().user.create({
        data: { email: `${run}-ops@t.local`, name: "Ops", staffRole: "OPS" },
      });
      const c = await db().user.create({ data: { email: `${run}-c@t.local`, name: "Sahip" } });
      await db().membership.create({ data: { tenantId: T, userId: c.id, role: "CLIENT_OWNER" } });
      ops = { userId: o.id, role: "OPS", tenantId: null };
      owner = { userId: c.id, role: "CLIENT_OWNER", tenantId: T };
      await db().stockItem.createMany({
        data: [
          { tenantId: T, sku: "A", name: "Ürün A", ean: "8690000000011" },
          { tenantId: T, sku: "B", name: "Ürün B" },
          { tenantId: O, sku: "X", name: "Yabancı" },
        ],
      });
      const sh = await db().shipment.create({ data: { tenantId: T, reference: `${run}-S` } });
      shipmentId = sh.id;
      await db().asnLine.createMany({
        data: [
          { tenantId: T, shipmentId, sku: "A", quantity: 3 },
          { tenantId: T, shipmentId, sku: "B", quantity: 2 },
        ],
      });
    });
    afterAll(async () => {
      await db().stockLot.deleteMany({ where: { tenantId: { in: [T, O] } } });
      await db().stockMovement.deleteMany({ where: { tenantId: { in: [T, O] } } });
      await db().auditLog.deleteMany({ where: { tenantId: { in: [T, O] } } });
      await db().outboxEvent.deleteMany({ where: { tenantId: { in: [T, O] } } });
      await db().tenant.deleteMany({ where: { id: { in: [T, O] } } });
      await db().user.deleteMany({ where: { email: { startsWith: run } } });
    });

    it("okutma sayar; başka firmanın etiketi ve bildirimde olmayan ürün uyarılır", async () => {
      expect(await scanReceive(ops, shipmentId, "8690000000011", 2, false)).toMatchObject({
        ok: true,
        sku: "A",
      });
      const x = await db().stockItem.findFirstOrThrow({ where: { tenantId: O } });
      expect(await scanReceive(ops, shipmentId, x.labelCode, 1, false)).toMatchObject({
        ok: false,
        kind: "foreign",
      });
      expect(await scanReceive(owner, shipmentId, "A", 1, false)).toMatchObject({ kind: "denied" });
      await setLineCount(
        ops,
        shipmentId,
        (await db().asnLine.findFirstOrThrow({ where: { shipmentId, sku: "B" } })).id,
        2,
        1,
      );
      const st = await receivingState(ops, shipmentId);
      expect(st?.lines.map((l) => [l.sku, l.counted, l.damaged])).toEqual([
        ["A", 2, 0],
        ["B", 2, 1],
      ]);
    });

    it("tamamlarken fark onayı ve raf ataması zorunlu", async () => {
      expect(await completeCounted(ops, shipmentId, false)).toMatchObject({ ok: false });
      const r = await completeCounted(ops, shipmentId, true);
      expect(r).toMatchObject({ ok: false });
      expect(r.error).toMatch(/Raf ataması zorunlu: A, B/);
      const a = await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku: "A" } });
      expect(await putaway(ops, a.labelCode, "RAFA-01-01")).toMatchObject({
        ok: true,
        to: "A-01-01",
      });
      await db().stockItem.updateMany({
        where: { tenantId: T, sku: "B" },
        data: { location: "A-01-02" },
      });
      expect(await completeCounted(ops, shipmentId, true)).toEqual({ ok: true });
      const items = await db().stockItem.findMany({
        where: { tenantId: T },
        orderBy: { sku: "asc" },
      });
      expect(items.map((i) => [i.sku, i.quantity])).toEqual([
        ["A", 2],
        ["B", 1],
      ]);
    });

    it("ürün kartı: müşteri kendi ürününü günceller; yabancı ürün ve hatalı alan reddedilir", async () => {
      const a = await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku: "A" } });
      expect(
        await updateProduct(owner, T, a.id, {
          hsCode: "6302 60 00",
          priceCents: "19,90",
          originCountry: "tr",
        }),
      ).toEqual({ ok: true });
      expect(await db().stockItem.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({
        hsCode: "63026000",
        priceCents: 1990,
        originCountry: "TR",
      });
      const x = await db().stockItem.findFirstOrThrow({ where: { tenantId: O } });
      expect(await updateProduct(owner, T, x.id, { hsCode: "630260" })).toMatchObject({
        ok: false,
      });
      expect(await updateProduct(owner, O, x.id, { hsCode: "630260" })).toMatchObject({
        ok: false,
        error: "Yetki yok",
      });
      expect(await updateProduct(owner, T, a.id, { hsCode: "12" })).toMatchObject({
        ok: false,
        fieldErrors: { hsCode: expect.any(String) },
      });
    });

    it("CSV içe aktarma ürün kartı sütunlarını kabul eder; hatalı satırı numarasıyla raporlar", async () => {
      const r = await importCatalog(
        T,
        "sku;ad;GTİP;Menşei;Net (g);Brüt (g);Fiyat;Kategori\nC;Ürün C;6302.60.00;TR;450;500;12,50;tekstil\nD;Ürün D;12;TR;;;;\n",
        owner.userId,
      );
      expect(r.created).toBe(1);
      expect(r.errors).toEqual([expect.stringMatching(/^Satır 3 \(D\): GTİP/)]);
      expect(
        await db().stockItem.findFirstOrThrow({ where: { tenantId: T, sku: "C" } }),
      ).toMatchObject({
        hsCode: "63026000",
        netWeightG: 450,
        grossWeightG: 500,
        priceCents: 1250,
        category: "tekstil",
      });
    });
  },
);
