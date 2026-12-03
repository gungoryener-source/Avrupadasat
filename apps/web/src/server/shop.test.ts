import { afterAll, describe, expect, it } from "vitest";
import { addCatalogImage, reviewProduct, saveProduct, submitProduct } from "./catalog";
import { db } from "./db";
import { shipDropshipForVendor } from "./dropship";
import {
  markShopOrderPaid,
  placeShopOrder,
  priceCart,
  setShopEnabled,
  shopOrderByToken,
  shopProducts,
} from "./shop";
import { mockPayments, stripePayments } from "./shop-payments";
import { applyVendor, setVendorStatus } from "./vendors";

const run = `sh${Date.now()}`;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const buyer = {
  firstName: "Anna",
  lastName: "Schmidt",
  email: `${run}@example.de`,
  street: "Musterstr. 1",
  zip: "10115",
  city: "Berlin",
  country: "DE",
  acceptTerms: true,
};

describe.skipIf(!process.env.DATABASE_URL)("/shop (D4)", () => {
  const vendorIds: string[] = [];
  const shopOrderIds: string[] = [];
  afterAll(async () => {
    const shop = await db().tenant.findUnique({ where: { systemRole: "SHOP" } });
    if (shop) {
      await db().dropshipOrder.deleteMany({
        where: { tenantId: shop.id, supplier: { vendorId: { in: vendorIds } } },
      });
    }
    await db().shopOrder.deleteMany({ where: { id: { in: shopOrderIds } } });
    await db().catalogProduct.deleteMany({ where: { vendorId: { in: vendorIds } } });
    await db().vendor.deleteMany({ where: { id: { in: vendorIds } } });
    await db().user.deleteMany({ where: { email: { startsWith: run } } });
  });

  it("mağazaya alma kuralları → sepet → ödeme (mock) → karşılama → kargo → alıcıya bildirim", async () => {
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
      `10.8.${run}`,
    );
    if (!r.ok) throw new Error("başvuru");
    vendorIds.push(r.vendorId);
    await setVendorStatus(r.vendorId, "APPROVED", null, staff);
    const userId = (await db().vendorMember.findFirstOrThrow({ where: { vendorId: r.vendorId } }))
      .userId;
    const A = { kind: "vendor" as const, vendorId: r.vendorId, userId };
    const saved = await saveProduct(A, r.vendorId, null, {
      title: "Peştemal",
      descriptionTr: "Pamuklu peştemal, 90x180 cm, hafif.",
      category: "tekstil",
      gpsrManufacturer: "Örnek Tekstil, Denizli",
      shipFromTr: true,
      shipFromDe: false,
      handlingDays: 2,
      variants: [
        { vendorSku: `${run}-P`, wholesaleCents: 700, rrpCents: 2490, stock: 5, weightGrams: 350 },
      ],
    });
    if (!saved.ok) throw new Error(saved.error);
    await addCatalogImage(A, saved.id, PNG);
    await submitProduct(A, saved.id);
    await reviewProduct(saved.id, "APPROVE", null, staff);

    // Almanca içerik ve AB sorumlu kişi olmadan mağazaya alınamaz
    expect((await setShopEnabled(saved.id, true, staff)).ok).toBe(false);
    await db().catalogProduct.update({
      where: { id: saved.id },
      data: {
        titleDe: "Hamamtuch aus Baumwolle",
        descriptionDe: "Leichtes Hamamtuch, 90 x 180 cm.",
        gpsrResponsible: "Örnek GmbH, Berlin",
      },
    });
    expect(await setShopEnabled(saved.id, true, staff)).toEqual({ ok: true });
    expect((await shopProducts({ q: "Hamamtuch" })).some((p) => p.id === saved.id)).toBe(true);

    const variant = await db().catalogVariant.findFirstOrThrow({ where: { productId: saved.id } });
    // Stoktan fazlası sipariş edilemez; fiyat sunucuda (önerilen satış fiyatı)
    expect((await priceCart([{ variantId: variant.id, quantity: 6 }])).problems).toHaveLength(1);
    const priced = await priceCart([{ variantId: variant.id, quantity: 2 }]);
    expect(priced.totals).toMatchObject({
      subtotalCents: 4980,
      shippingCents: 0,
      totalCents: 4980,
    });

    expect(
      (
        await placeShopOrder(
          { ...buyer, zip: "1" },
          [{ variantId: variant.id, quantity: 2 }],
          "10.0.0.1",
          mockPayments,
        )
      ).ok,
    ).toBe(false);
    const placed = await placeShopOrder(
      buyer,
      [{ variantId: variant.id, quantity: 2 }],
      `10.6.${run}`,
      mockPayments,
    );
    if (!placed.ok) throw new Error(JSON.stringify(placed));
    expect(placed.redirect).toContain("/shop/zahlung-test/");
    const token = placed.redirect.split("/").pop()!;
    const o = await shopOrderByToken(token);
    expect(o?.status).toBe("PENDING_PAYMENT");
    shopOrderIds.push(o!.id);
    // Kişisel veri ve tutarlar şifreli
    const raw = await db().shopOrder.findUniqueOrThrow({ where: { id: o!.id } });
    expect(raw.dataEnc).not.toContain("Schmidt");
    expect(raw.dataEnc).not.toContain("4980");

    expect(await markShopOrderPaid(o!.id, o!.paymentRef)).toBe(true);
    expect(await markShopOrderPaid(o!.id, o!.paymentRef)).toBe(false); // tekrar etkisiz
    const paid = await db().shopOrder.findUniqueOrThrow({ where: { id: o!.id } });
    expect(paid.status).toBe("PAID");
    expect(paid.orderId).not.toBeNull();
    expect(
      await db().outboxEvent.count({
        where: { type: "shop.order_confirmed.v1", idempotencyKey: `shop-confirm:${o!.id}` },
      }),
    ).toBe(1);
    // Tedarikçiye PO (toptan fiyatla), tedarikçi stoğu düştü
    const po = await db().dropshipOrder.findFirstOrThrow({ where: { orderId: paid.orderId! } });
    expect(po.valueCents).toBe(1400);
    expect((await db().catalogVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock).toBe(
      3,
    );

    expect(
      await shipDropshipForVendor(r.vendorId, userId, po.id, "UPS", "1Z999AA10123456784"),
    ).toEqual({ ok: true });
    const shipped = await db().shopOrder.findUniqueOrThrow({ where: { id: o!.id } });
    expect(shipped).toMatchObject({ status: "SHIPPED", trackingNo: "1Z999AA10123456784" });
    expect(
      await db().outboxEvent.count({
        where: { type: "shop.order_shipped.v1", idempotencyKey: `shop-shipped:${o!.id}` },
      }),
    ).toBe(1);
  });

  it("Stripe adaptörü: oturum oluşturma ve sunucu tarafı doğrulama", async () => {
    const calls: { url: string; body?: string }[] = [];
    const fake: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), body: init?.body as string | undefined });
      if (String(url).endsWith("/checkout/sessions"))
        return new Response(
          JSON.stringify({ id: "cs_test_1", url: "https://checkout.stripe.com/x" }),
        );
      return new Response(JSON.stringify({ payment_status: "paid", client_reference_id: "ord1" }));
    };
    const s = stripePayments("sk_test", fake);
    const c = await s.createCheckout({
      orderId: "ord1",
      number: "AS-1",
      email: "a@example.de",
      items: [{ title: "Tuch", quantity: 2, unitCents: 1990 }],
      shippingCents: 490,
      successUrl: "https://x/shop/bestellung/t",
      cancelUrl: "https://x/shop/warenkorb",
    });
    expect(c).toEqual({ url: "https://checkout.stripe.com/x", ref: "cs_test_1" });
    expect(calls[0]!.body).toContain("line_items%5B1%5D%5Bprice_data%5D%5Bunit_amount%5D=490");
    expect(calls[0]!.body).toContain("session_id%3D%7BCHECKOUT_SESSION_ID%7D");
    expect(await s.isPaid("cs_test_1", "ord1")).toBe(true);
    expect(await s.isPaid("cs_test_1", "baska")).toBe(false);
    expect(await s.isPaid("../etc", "ord1")).toBe(false);
  });
});
