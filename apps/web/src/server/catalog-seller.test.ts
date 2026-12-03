import { afterAll, describe, expect, it } from "vitest";
import { reviewProduct, saveProduct, submitProduct, addCatalogImage } from "./catalog";
import {
  addToStore,
  reconciliation,
  sellerCatalog,
  setPriceRule,
  vendorOrders,
} from "./catalog-seller";
import { db } from "./db";
import { shipDropshipForVendor } from "./dropship";
import type { MarketplaceAdapter } from "./marketplace";
import { syncOrders } from "./orders";
import { applyVendor, setVendorStatus } from "./vendors";

const run = `cs${Date.now()}`;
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

async function vendor(n: string, staff: string) {
  const r = await applyVendor(
    {
      name: `${run}-${n}`,
      legalName: `${run}-${n} A.Ş.`,
      contactName: "Ali Veli",
      email: `${run}-${n}@ornek.de`,
      phone: "+90 555 000 0000",
      city: "Bursa",
      consentKvkk: true,
      consentTerms: true,
    },
    `10.9.${n.charCodeAt(0)}.${run}`,
  );
  if (!r.ok) throw new Error("başvuru");
  await setVendorStatus(r.vendorId, "APPROVED", null, staff);
  const userId = (await db().vendorMember.findFirstOrThrow({ where: { vendorId: r.vendorId } }))
    .userId;
  return { vendorId: r.vendorId, actor: { kind: "vendor" as const, vendorId: r.vendorId, userId } };
}

describe.skipIf(!process.env.DATABASE_URL)("satıcı dropship kataloğu (D2)", () => {
  const vendorIds: string[] = [];
  const tenants: string[] = [];
  afterAll(async () => {
    await db().dropshipOrder.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().supplier.deleteMany({ where: { tenantId: { in: tenants } } });
    await db().tenant.deleteMany({ where: { id: { in: tenants } } });
    await db().catalogProduct.deleteMany({ where: { vendorId: { in: vendorIds } } });
    await db().vendorMember.deleteMany({ where: { vendorId: { in: vendorIds } } });
    await db().vendor.deleteMany({ where: { id: { in: vendorIds } } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("ekle → fiyat kuralı → stok/fiyat senkronu → sipariş → tedarikçi kargolar → mutabakat", async () => {
    const staff = (
      await db().user.create({ data: { email: `${run}-staff@ornek.de`, name: "Ekip" } })
    ).id;
    const A = await vendor("a", staff);
    const B = await vendor("b", staff);
    vendorIds.push(A.vendorId, B.vendorId);
    const T = (await db().tenant.create({ data: { name: `${run}-t`, slug: `${run}-t` } })).id;
    const X = (await db().tenant.create({ data: { name: `${run}-x`, slug: `${run}-x` } })).id;
    tenants.push(T, X);
    await db().marketplaceConnection.create({ data: { tenantId: T, channel: "AMAZON" } });

    const saved = await saveProduct(A.actor, A.vendorId, null, {
      title: "Bakır cezve",
      descriptionTr: "Elde dövme bakır cezve, 300 ml, ahşap sap.",
      category: "ev-mutfak",
      gpsrManufacturer: "Örnek Bakır, Gaziantep",
      shipFromTr: true,
      shipFromDe: false,
      handlingDays: 3,
      variants: [
        {
          vendorSku: `${run}-CZ`,
          wholesaleCents: 1000,
          rrpCents: 2990,
          stock: 7,
          weightGrams: 400,
        },
      ],
    });
    if (!saved.ok) throw new Error(saved.error);
    // Yayında olmayan ürün katalogda görünmez ve eklenemez
    const variant = await db().catalogVariant.findFirstOrThrow({ where: { productId: saved.id } });
    expect((await addToStore(T, staff, [variant.id])).ok).toBe(false);
    await addCatalogImage(A.actor, saved.id, PNG);
    await submitProduct(A.actor, saved.id);
    await reviewProduct(saved.id, "APPROVE", null, staff);
    expect((await sellerCatalog(T, { q: "Bakır cezve" })).rows.some((r) => r.id === saved.id)).toBe(
      true,
    );

    const add = await addToStore(T, staff, [variant.id], {
      markupPct: 60,
      markupFixedCents: 0,
      round99: true,
    });
    expect(add).toEqual({ ok: true, added: 1, skipped: 0 });
    // Tekrar eklemek çift kayıt üretmez
    expect(await addToStore(T, staff, [variant.id])).toEqual({ ok: true, added: 0, skipped: 1 });
    const item = await db().stockItem.findFirstOrThrow({
      where: { tenantId: T, catalogVariantId: variant.id },
    });
    expect(item).toMatchObject({
      fulfillmentMode: "DROPSHIP",
      quantity: 7,
      costCents: 1000,
      priceCents: 1999,
    });
    expect(await db().productContent.count({ where: { tenantId: T, sku: item.sku } })).toBe(1);

    // Tedarikçi fiyat ve stok değiştirir → satıcı kartı güncellenir (kurallı fiyat)
    await saveProduct(A.actor, A.vendorId, saved.id, {
      title: "Bakır cezve",
      descriptionTr: "Elde dövme bakır cezve, 300 ml, ahşap sap.",
      category: "ev-mutfak",
      gpsrManufacturer: "Örnek Bakır, Gaziantep",
      shipFromTr: true,
      shipFromDe: false,
      handlingDays: 3,
      variants: [
        {
          vendorSku: `${run}-CZ`,
          wholesaleCents: 1200,
          rrpCents: 2990,
          stock: 4,
          weightGrams: 400,
        },
      ],
    });
    let it2 = await db().stockItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(it2).toMatchObject({ quantity: 4, costCents: 1200, priceCents: 2299 });
    // Fiyat kuralı değişikliği (başka firmanın kartına uygulanamaz)
    expect(
      (
        await setPriceRule(
          X,
          item.id,
          { markupPct: 100, markupFixedCents: 0, round99: true },
          staff,
        )
      ).ok,
    ).toBe(false);
    expect(
      (
        await setPriceRule(
          T,
          item.id,
          { markupPct: 100, markupFixedCents: 0, round99: false },
          staff,
        )
      ).ok,
    ).toBe(true);
    it2 = await db().stockItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(it2.priceCents).toBe(2856);

    // Sipariş: PO katalog tedarikçisine toptan fiyatla açılır, tedarikçi stoğu düşer
    const tracking: string[] = [];
    const a: MarketplaceAdapter = {
      channel: "AMAZON",
      async fetchOrders() {
        return [
          {
            externalId: `305-${run}`,
            orderedAt: new Date(),
            buyer,
            lines: [{ sku: item.sku, quantity: 2, priceCents: 2856, externalLineId: "L1" }],
          },
        ];
      },
      async pushTracking(id, c, no) {
        tracking.push(`${id}|${c}|${no}`);
      },
      async pushStock() {},
    };
    expect(await syncOrders(T, "AMAZON", a)).toMatchObject({ ok: true, imported: 1 });
    const po = await db().dropshipOrder.findFirstOrThrow({ where: { tenantId: T } });
    expect(po.valueCents).toBe(2400);
    expect((await db().catalogVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock).toBe(
      2,
    );
    expect((await db().stockItem.findUniqueOrThrow({ where: { id: item.id } })).quantity).toBe(2);

    // Tedarikçi paneli: A görür (adres açık), B görmez ve kargolayamaz
    const ordersA = await vendorOrders(A.vendorId, "open");
    expect(ordersA).toHaveLength(1);
    expect(ordersA[0]!.shipTo?.city).toBe("Berlin");
    expect(JSON.stringify(ordersA)).not.toContain("2856"); // satıcı fiyatı tedarikçiye gitmez
    expect(await vendorOrders(B.vendorId, "open")).toHaveLength(0);
    expect(
      (
        await shipDropshipForVendor(
          B.vendorId,
          B.actor.userId,
          po.id,
          "UPS",
          "1Z999AA10123456784",
          a,
        )
      ).ok,
    ).toBe(false);
    expect(
      await shipDropshipForVendor(
        A.vendorId,
        A.actor.userId,
        po.id,
        "UPS",
        "1Z999AA10123456784",
        a,
      ),
    ).toEqual({ ok: true });
    expect(tracking).toEqual([`305-${run}|UPS|1Z999AA10123456784`]);
    const order = await db().order.findFirstOrThrow({
      where: { tenantId: T, externalId: `305-${run}` },
    });
    expect(order.status).toBe("SHIPPED");

    // Mutabakat (yalnız kayıt): satıcı, tedarikçi ve kapsam izolasyonu
    const ym = new Date().toISOString().slice(0, 7);
    expect(await reconciliation(ym, { vendorId: A.vendorId })).toMatchObject([
      { tenantId: T, orders: 1, units: 2, valueCents: 2400 },
    ]);
    expect(await reconciliation(ym, { vendorId: B.vendorId })).toEqual([]);
    expect(await reconciliation(ym, { tenantId: X })).toEqual([]);

    // Tedarikçi askıya alınınca satıcı kartının stoğu 0
    await setVendorStatus(A.vendorId, "SUSPENDED", "test", staff);
    expect((await db().stockItem.findUniqueOrThrow({ where: { id: item.id } })).quantity).toBe(0);
  });
});
