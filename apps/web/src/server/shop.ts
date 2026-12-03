/**
 * D4 — /shop: platformun kendi Almanca B2C mağazası. Satıcı (Verkäufer) platformdur; ürünler
 * katalogdan ekip onayıyla mağazaya alınır (shopEnabled). Sipariş ödendiğinde mağaza hesabında
 * (Tenant.systemRole = "SHOP") WEBSHOP siparişi açılır; karşılama dropship/depo akışıyla olur.
 * Alıcı bilgileri, kalemler ve tutarlar şifreli saklanır.
 */
import { brand } from "@avrupadasat/core/brand.config";
import {
  shopProblems,
  cartTotals,
  type CartLine,
  checkoutInput,
  CHECKOUT_ERRORS,
  type PricedLine,
} from "@avrupadasat/core/shop";
import type { Prisma } from "@avrupadasat/db";
import { decryptField, encryptField } from "@avrupadasat/db/crypto";
import { audit } from "./audit";
import { imagesOf } from "./catalog";
import { addToStore, sellable } from "./catalog-seller";
import { db } from "./db";
import { env } from "./env";
import { emit } from "./outbox";
import { type PaymentProvider, shopPayments as payments } from "./shop-payments";
import { hit } from "./rate-limit";
import { randomToken, sha256 } from "./tokens";

/** Mağazada görünür ürün koşulu */
const SHOP_LIVE = {
  shopEnabled: true,
  status: "APPROVED",
  vendor: { status: "APPROVED" },
  titleDe: { not: null },
  descriptionDe: { not: null },
} as const;

const VARIANT_SELECT = {
  id: true,
  vendorSku: true,
  optionLabel: true,
  ean: true,
  rrpCents: true,
  stock: true,
  stockDe: true,
  active: true,
  weightGrams: true,
} as const;

type LiveVariant = { stock: number; stockDe: number; active: boolean };
type LiveProduct = {
  status: string;
  approvedAt: Date | null;
  shipFromTr: boolean;
  shipFromDe: boolean;
  vendor: { status: string };
};
const available = (v: LiveVariant, p: LiveProduct) => sellable({ ...v, product: p });

export async function shopProducts(opts: { category?: string; q?: string } = {}) {
  const q = opts.q?.trim().slice(0, 80);
  const rows = await db().catalogProduct.findMany({
    where: {
      ...SHOP_LIVE,
      ...(opts.category ? { category: opts.category } : {}),
      ...(q ? { titleDe: { contains: q, mode: "insensitive" } } : {}),
    },
    include: {
      vendor: { select: { status: true } },
      variants: { where: { active: true }, select: VARIANT_SELECT, orderBy: { rrpCents: "asc" } },
    },
    orderBy: { approvedAt: "desc" },
    take: 120,
  });
  return rows
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.titleDe!,
      category: p.category,
      fromCents: p.variants[0]?.rrpCents ?? 0,
      hasImage: imagesOf(p).length > 0,
      inStock: p.variants.some((v) => available(v, p) > 0),
      fromDe: p.shipFromDe && p.variants.some((v) => v.stockDe > 0),
    }))
    .filter((p) => p.fromCents > 0);
}

export async function shopProduct(slug: string) {
  const p = await db().catalogProduct.findFirst({
    where: { slug, ...SHOP_LIVE },
    include: {
      vendor: { select: { status: true } },
      variants: { where: { active: true }, select: VARIANT_SELECT, orderBy: { vendorSku: "asc" } },
    },
  });
  if (!p) return null;
  return {
    ...p,
    imageCount: imagesOf(p).length,
    variants: p.variants.map((v) => ({ ...v, available: available(v, p) })),
  };
}

/** Sepet fiyatlaması: fiyat ve stok her zaman sunucuda yeniden okunur */
export async function priceCart(cart: CartLine[]) {
  const variants = await db().catalogVariant.findMany({
    where: { id: { in: cart.map((c) => c.variantId) }, active: true, product: SHOP_LIVE },
    include: {
      product: {
        select: {
          id: true,
          slug: true,
          titleDe: true,
          status: true,
          approvedAt: true,
          shipFromTr: true,
          shipFromDe: true,
          handlingDays: true,
          images: true,
          vendor: { select: { status: true } },
        },
      },
    },
  });
  const lines: (PricedLine & {
    slug: string;
    productId: string;
    available: number;
    option: string | null;
  })[] = [];
  const problems: string[] = [];
  for (const c of cart) {
    const v = variants.find((x) => x.id === c.variantId);
    if (!v) {
      problems.push("Ein Artikel ist nicht mehr verfügbar und wurde entfernt.");
      continue;
    }
    const avail = available(v, v.product);
    if (avail < c.quantity) problems.push(`${v.product.titleDe}: nur noch ${avail} verfügbar.`);
    lines.push({
      variantId: v.id,
      productId: v.product.id,
      slug: v.product.slug,
      sku: v.vendorSku,
      title: v.optionLabel ? `${v.product.titleDe} – ${v.optionLabel}` : v.product.titleDe!,
      option: v.optionLabel,
      quantity: c.quantity,
      unitCents: v.rrpCents,
      available: avail,
    });
  }
  return { lines, totals: cartTotals(lines), problems };
}

/* ——— Mağaza hesabı ——— */

export async function ensureShopTenant(): Promise<string> {
  const t = await db().tenant.findUnique({ where: { systemRole: "SHOP" } });
  if (t) return t.id;
  return (
    await db().tenant.create({
      data: {
        name: `${brand.name} Shop`,
        slug: `${brand.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-shop`,
        status: "ACTIVE",
        systemRole: "SHOP",
      },
    })
  ).id;
}

/** Mağaza hesabında ürün kartları: fiyat = mağaza fiyatı (önerilen satış fiyatı), kural yok */
async function ensureShopItems(tenantId: string, variantIds: string[]) {
  await addToStore(tenantId, null, variantIds, {
    markupPct: 0,
    markupFixedCents: 0,
    round99: false,
  });
  const variants = await db().catalogVariant.findMany({ where: { id: { in: variantIds } } });
  for (const v of variants)
    await db().stockItem.updateMany({
      where: { tenantId, catalogVariantId: v.id },
      data: { priceCents: v.rrpCents, markupPct: null, markupFixedCents: null },
    });
  const items = await db().stockItem.findMany({
    where: { tenantId, catalogVariantId: { in: variantIds } },
    select: { sku: true, catalogVariantId: true },
  });
  return new Map(items.map((i) => [i.catalogVariantId!, i.sku]));
}

/* ——— Sipariş ——— */

interface ShopOrderData {
  buyer: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    street: string;
    zip: string;
    city: string;
    country: string;
  };
  items: { variantId: string; sku: string; title: string; quantity: number; unitCents: number }[];
  amounts: ReturnType<typeof cartTotals>;
}

export const readShopData = (enc: string) => JSON.parse(decryptField(enc)) as ShopOrderData;

function orderNumber(now = new Date()) {
  const d = now.toISOString().slice(0, 10).replace(/-/g, "");
  return `AS-${d}-${randomToken(4)
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 6)
    .toUpperCase()}`;
}

export type PlaceResult =
  | { ok: true; redirect: string }
  | { ok: false; error?: string; fieldErrors?: Record<string, string> };

export async function placeShopOrder(
  raw: unknown,
  cart: CartLine[],
  ip: string | null,
  provider: PaymentProvider = payments(),
): Promise<PlaceResult> {
  const p = checkoutInput.safeParse(raw);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) {
      const k = String(i.path[0] ?? "form");
      fieldErrors[k] ??= CHECKOUT_ERRORS[k] ?? "Ungültige Eingabe";
    }
    return { ok: false, fieldErrors };
  }
  if (!(await hit(`shop-order:ip:${ip ?? "?"}`, 10, 3600)))
    return { ok: false, error: "Zu viele Bestellversuche. Bitte später erneut versuchen." };
  const priced = await priceCart(cart);
  if (!priced.lines.length) return { ok: false, error: "Ihr Warenkorb ist leer." };
  if (priced.problems.length) return { ok: false, error: priced.problems.join(" ") };
  const token = randomToken();
  const data: ShopOrderData = {
    buyer: {
      ...p.data,
      email: p.data.email.toLowerCase(),
      phone: p.data.phone || undefined,
    } as ShopOrderData["buyer"],
    items: priced.lines.map((l) => ({
      variantId: l.variantId,
      sku: l.sku,
      title: l.title,
      quantity: l.quantity,
      unitCents: l.unitCents,
    })),
    amounts: priced.totals,
  };
  const order = await db().shopOrder.create({
    data: {
      number: orderNumber(),
      tokenHash: sha256(token),
      tokenEnc: encryptField(token),
      emailHash: sha256(data.buyer.email),
      dataEnc: encryptField(JSON.stringify(data)),
      paymentProvider: provider.name,
    },
  });
  const orderUrl = `${env.appUrl}/shop/bestellung/${token}`;
  try {
    const c = await provider.createCheckout({
      orderId: order.id,
      number: order.number,
      email: data.buyer.email,
      items: data.items,
      shippingCents: data.amounts.shippingCents,
      successUrl: orderUrl,
      cancelUrl: `${env.appUrl}/shop/warenkorb`,
    });
    await db().shopOrder.update({ where: { id: order.id }, data: { paymentRef: c.ref } });
    return { ok: true, redirect: c.url };
  } catch (e) {
    await db().shopOrder.update({ where: { id: order.id }, data: { status: "CANCELED" } });
    console.error("[shop] ödeme oturumu", (e as Error).message);
    return {
      ok: false,
      error: "Die Zahlung konnte nicht gestartet werden. Bitte später erneut versuchen.",
    };
  }
}

export async function shopOrderByToken(token: string) {
  if (!token || token.length > 100) return null;
  const o = await db().shopOrder.findUnique({ where: { tokenHash: sha256(token) } });
  return o ? { ...o, data: readShopData(o.dataEnc) } : null;
}

/**
 * Ödeme onayı: sipariş "Bezahlt" olur, mağaza hesabında WEBSHOP siparişi açılır (dropship/depo
 * yönlendirmesi), alıcıya onay e-postası (Widerrufsbelehrung ile) gider. Tekrar çağrı etkisizdir.
 */
export async function markShopOrderPaid(orderId: string, ref: string | null): Promise<boolean> {
  const u = await db().shopOrder.updateMany({
    where: { id: orderId, status: "PENDING_PAYMENT" },
    data: { status: "PAID", paidAt: new Date(), ...(ref ? { paymentRef: ref } : {}) },
  });
  if (u.count !== 1) return false;
  const o = await db().shopOrder.findUniqueOrThrow({ where: { id: orderId } });
  const d = readShopData(o.dataEnc);
  const tenantId = await ensureShopTenant();
  const skus = await ensureShopItems(
    tenantId,
    d.items.map((i) => i.variantId),
  );
  const { createWarehouseOrder } = await import("./orders");
  const r = await createWarehouseOrder(
    tenantId,
    o.number,
    {
      name: `${d.buyer.firstName} ${d.buyer.lastName}`,
      street: d.buyer.street,
      zip: d.buyer.zip,
      city: d.buyer.city,
      country: d.buyer.country,
    },
    d.items.map((i) => ({
      sku: skus.get(i.variantId) ?? i.sku,
      quantity: i.quantity,
      priceCents: i.unitCents,
    })),
    "WEBSHOP",
  );
  await db().shopOrder.update({ where: { id: o.id }, data: { orderId: r.orderId } });
  const { routeDePurchaseOrders } = await import("./vendor-warehouse");
  await routeDePurchaseOrders();
  await emit(
    db() as unknown as Prisma.TransactionClient,
    "shop.order_confirmed.v1",
    { email: d.buyer.email, number: o.number, tokenEnc: o.tokenEnc },
    { idempotencyKey: `shop-confirm:${o.id}` },
  );
  await audit({
    action: "shop.order_paid",
    entity: "ShopOrder",
    entityId: o.id,
    meta: { provider: o.paymentProvider },
  });
  return true;
}

/** Dönüşte ödeme doğrulaması (Stripe) */
export async function confirmShopPayment(
  token: string,
  sessionId: string | undefined,
  provider = payments(),
) {
  const o = await db().shopOrder.findUnique({ where: { tokenHash: sha256(token) } });
  if (!o || o.status !== "PENDING_PAYMENT" || provider.name === "mock") return;
  const ref = sessionId ?? o.paymentRef;
  if (ref && ref === o.paymentRef && (await provider.isPaid(ref, o.id)))
    await markShopOrderPaid(o.id, ref);
}

/** Karşılama siparişi kargolandı → mağaza siparişi "Versandt", alıcıya e-posta */
export async function onShopFulfilmentShipped(
  orderId: string,
  carrier: string,
  trackingNo: string,
) {
  const o = await db().shopOrder.findUnique({ where: { orderId } });
  if (!o || o.status !== "PAID") return;
  await db().shopOrder.update({
    where: { id: o.id },
    data: { status: "SHIPPED", carrier, trackingNo, shippedAt: new Date() },
  });
  const d = readShopData(o.dataEnc);
  await emit(
    db() as unknown as Prisma.TransactionClient,
    "shop.order_shipped.v1",
    {
      email: d.buyer.email,
      number: o.number,
      carrier,
      trackingNo,
      tokenEnc: o.tokenEnc,
    },
    { idempotencyKey: `shop-shipped:${o.id}` },
  );
}

/* ——— Ekip ——— */

export async function setShopEnabled(
  productId: string,
  on: boolean,
  actorUserId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const p = await db().catalogProduct.findUnique({ where: { id: productId } });
  if (!p) return { ok: false, error: "Ürün bulunamadı" };
  if (on) {
    const problems = shopProblems(p);
    if (problems.length) return { ok: false, error: `Mağazaya alınamaz: ${problems.join(", ")}` };
  }
  await db().catalogProduct.update({ where: { id: p.id }, data: { shopEnabled: on } });
  await audit({
    actorUserId,
    action: "catalog.reviewed",
    entity: "CatalogProduct",
    entityId: p.id,
    meta: { shopEnabled: on },
  });
  return { ok: true };
}

export async function shopOrdersForStaff(take = 200) {
  const rows = await db().shopOrder.findMany({ orderBy: { createdAt: "desc" }, take });
  return rows.map((r) => {
    const d = readShopData(r.dataEnc);
    return {
      id: r.id,
      number: r.number,
      status: r.status,
      createdAt: r.createdAt,
      paidAt: r.paidAt,
      provider: r.paymentProvider,
      buyer: `${d.buyer.firstName} ${d.buyer.lastName}, ${d.buyer.zip} ${d.buyer.city}`,
      items: d.items.reduce((a, i) => a + i.quantity, 0),
      totalCents: d.amounts.totalCents,
      trackingNo: r.trackingNo,
      orderId: r.orderId,
    };
  });
}
