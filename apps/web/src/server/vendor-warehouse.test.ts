import { afterAll, describe, expect, it } from "vitest";
import { addCatalogImage, reviewProduct, saveProduct, submitProduct } from "./catalog";
import { addToStore } from "./catalog-seller";
import { db } from "./db";
import { shipDropshipForVendor } from "./dropship";
import { saveEuParty } from "./eu-party";
import type { MarketplaceAdapter } from "./marketplace";
import { shipOrder, syncOrders } from "./orders";
import { receiveShipment } from "./shipments";
import { applyVendor, setVendorStatus } from "./vendors";
import { ensureVendorWarehouse, vendorAsn } from "./vendor-warehouse";

const run = `vw${Date.now()}`;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const buyer = {
  name: "Anna Schmidt",
  street: "Musterstr. 1",
  zip: "10115",
  city: "Berlin",
  country: "DE",
};

describe.skipIf(!process.env.DATABASE_URL)("tedarikçi Almanya deposu (D3)", () => {
  const vendorIds: string[] = [];
  const tenants: string[] = [];
  afterAll(async () => {
    await db().dropshipOrder.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().supplier.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().tenant.deleteMany({
      where: { OR: [{ id: { in: tenants } }, { vendorId: { in: vendorIds } }] },
    });
    await db().catalogProduct.deleteMany({ where: { vendorId: { in: vendorIds } } });
    await db().vendor.deleteMany({ where: { id: { in: vendorIds } } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("ASN → mal kabul → stockDe → DE yolu → depo kargolar → satıcı siparişi kargolandı", async () => {
    const staff = (
      await db().user.create({ data: { email: `${run}-staff@ornek.de`, name: "Ekip" } })
    ).id;
    const r = await applyVendor(
      {
        name: `${run}-v`,
        legalName: `${run}-v A.Ş.`,
        contactName: "Ali Veli",
        email: `${run}-v@ornek.de`,
        phone: "+90 555 000 0000",
        city: "Bursa",
        consentKvkk: true,
        consentTerms: true,
      },
      `10.7.${run}`,
    );
    if (!r.ok) throw new Error("başvuru");
    vendorIds.push(r.vendorId);
    await setVendorStatus(r.vendorId, "APPROVED", null, staff);
    const userId = (await db().vendorMember.findFirstOrThrow({ where: { vendorId: r.vendorId } }))
      .userId;
    const A = { kind: "vendor" as const, vendorId: r.vendorId, userId };
    const sku = `${run}-HV`;
    const saved = await saveProduct(A, r.vendorId, null, {
      title: "Havlu",
      descriptionTr: "Pamuklu banyo havlusu, 70x140 cm.",
      category: "tekstil",
      gpsrManufacturer: "Örnek Tekstil, Denizli",
      shipFromTr: true,
      shipFromDe: true,
      handlingDays: 3,
      variants: [
        { vendorSku: sku, wholesaleCents: 600, rrpCents: 1990, stock: 50, weightGrams: 600 },
      ],
    });
    if (!saved.ok) throw new Error(saved.error);
    await addCatalogImage(A, saved.id, PNG);
    await submitProduct(A, saved.id);
    await reviewProduct(saved.id, "APPROVE", null, staff);

    // Başka tedarikçinin / DE'si kapalı ürün depoya bildirilemez
    expect(
      (
        await vendorAsn(r.vendorId, userId, {
          reference: "X",
          pallets: 0,
          cartons: 1,
          lines: [{ sku: "YOK", quantity: 1 }],
        })
      ).ok,
    ).toBe(false);
    const wh = await ensureVendorWarehouse(r.vendorId, userId);
    await saveEuParty(
      wh,
      {
        importerModel: "OWN_DE_COMPANY",
        responsibleName: "Örnek GmbH",
        responsibleAddress: "Musterstraße 1, 10115 Berlin",
        responsibleEmail: "produkt@ornek.de",
      } as never,
      staff,
    );
    const asn = await vendorAsn(r.vendorId, userId, {
      reference: `ASN-${run}`,
      pallets: 0,
      cartons: 2,
      lines: [{ sku, quantity: 10 }],
    });
    if (!asn.ok) throw new Error(asn.error);
    await receiveShipment(wh, asn.shipmentId, [{ sku, receivedQty: 10, damagedQty: 0 }], staff);
    const variant = await db().catalogVariant.findFirstOrThrow({ where: { vendorSku: sku } });
    expect(variant.stockDe).toBe(10);

    // Satıcı ekler: satılabilir = TR 50 + DE 10
    const T = (await db().tenant.create({ data: { name: `${run}-t`, slug: `${run}-t` } })).id;
    tenants.push(T);
    await db().marketplaceConnection.create({ data: { tenantId: T, channel: "AMAZON" } });
    await addToStore(T, staff, [variant.id], { markupPct: 60, markupFixedCents: 0, round99: true });
    const item = await db().stockItem.findFirstOrThrow({
      where: { tenantId: T, catalogVariantId: variant.id },
    });
    expect(item.quantity).toBe(60);

    const tracking: string[] = [];
    const orders = [
      {
        externalId: `306-DE-${run}`,
        orderedAt: new Date(),
        buyer,
        lines: [{ sku: item.sku, quantity: 3, priceCents: 1599, externalLineId: "L1" }],
      },
      {
        externalId: `306-TR-${run}`,
        orderedAt: new Date(),
        buyer,
        lines: [{ sku: item.sku, quantity: 20, priceCents: 1599, externalLineId: "L2" }],
      },
    ];
    const a: MarketplaceAdapter = {
      channel: "AMAZON",
      async fetchOrders() {
        return orders;
      },
      async pushTracking(id, c, no) {
        tracking.push(`${id}|${c}|${no}`);
      },
      async pushStock() {},
    };
    expect(await syncOrders(T, "AMAZON", a)).toMatchObject({ ok: true, imported: 2 });
    const pos = await db().dropshipOrder.findMany({
      where: { tenantId: T },
      orderBy: { valueCents: "asc" },
    });
    expect(pos.map((p) => p.route)).toEqual(["DE", "TR"]);
    const de = pos[0]!;
    expect(de.warehouseOrderId).not.toBeNull();
    // Depo hesabında stok ayrıldı; TR stoğu yalnız TR siparişi kadar düştü
    const whItem = await db().stockItem.findFirstOrThrow({ where: { tenantId: wh, sku } });
    expect(whItem.reserved).toBe(3);
    const v2 = await db().catalogVariant.findUniqueOrThrow({ where: { id: variant.id } });
    expect([v2.stock, v2.stockDe]).toEqual([30, 7]);

    // Tedarikçi DE PO'sunu kapatamaz; depo kargolayınca PO ve satıcı siparişi kapanır
    expect(
      (await shipDropshipForVendor(r.vendorId, userId, de.id, "DHL", "00340434161234567890", a)).ok,
    ).toBe(false);
    await db().order.update({ where: { id: de.warehouseOrderId! }, data: { status: "PACKED" } });
    expect(await shipOrder(wh, de.warehouseOrderId!, "DHL", "00340434161234567890", staff)).toEqual(
      { ok: true },
    );
    expect((await db().dropshipOrder.findUniqueOrThrow({ where: { id: de.id } })).status).toBe(
      "SHIPPED",
    );
    const sellerOrder = await db().order.findFirstOrThrow({
      where: { tenantId: T, externalId: `306-DE-${run}` },
    });
    expect(sellerOrder).toMatchObject({ status: "SHIPPED", trackingNo: "00340434161234567890" });
  });
});
