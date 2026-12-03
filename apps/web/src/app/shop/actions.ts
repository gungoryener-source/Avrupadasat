"use server";
import { redirect } from "next/navigation";
import { MAX_LINE_QTY, storeEnabled } from "@avrupadasat/core/shop";
import { clientIp } from "@/server/session";
import { markShopOrderPaid, placeShopOrder, shopOrderByToken } from "@/server/shop";
import { shopPayments } from "@/server/shop-payments";
import { readCart, writeCart } from "./cart";

function guard() {
  if (!storeEnabled()) redirect("/");
}

export async function addToCartAction(fd: FormData) {
  guard();
  const variantId = String(fd.get("variantId") ?? "");
  const q = Math.min(MAX_LINE_QTY, Math.max(1, Number(fd.get("quantity") ?? 1) || 1));
  const cart = await readCart();
  const ex = cart.find((c) => c.variantId === variantId);
  if (ex) ex.quantity = Math.min(MAX_LINE_QTY, ex.quantity + q);
  else cart.push({ variantId, quantity: q });
  await writeCart(cart);
  redirect("/shop/warenkorb");
}

export async function updateCartAction(fd: FormData) {
  guard();
  const variantId = String(fd.get("variantId") ?? "");
  const q = Math.min(MAX_LINE_QTY, Math.max(0, Number(fd.get("quantity") ?? 0) || 0));
  const cart = (await readCart())
    .map((c) => (c.variantId === variantId ? { ...c, quantity: q } : c))
    .filter((c) => c.quantity > 0);
  await writeCart(cart);
  redirect("/shop/warenkorb");
}

export type CheckoutState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

export async function checkoutAction(_: CheckoutState, fd: FormData): Promise<CheckoutState> {
  guard();
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const r = await placeShopOrder(
    {
      firstName: s("firstName"),
      lastName: s("lastName"),
      email: s("email"),
      phone: s("phone") || undefined,
      street: s("street"),
      zip: s("zip"),
      city: s("city"),
      country: s("country") || "DE",
      acceptTerms: fd.get("acceptTerms") === "on",
    },
    await readCart(),
    await clientIp(),
  );
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  await writeCart([]);
  redirect(r.redirect);
}

/** Yalnız mock ödeme modunda: test ödemesini tamamlar */
export async function mockPayAction(fd: FormData) {
  guard();
  if (shopPayments().name !== "mock") redirect("/shop");
  const token = String(fd.get("token") ?? "");
  const o = await shopOrderByToken(token);
  if (o && o.paymentProvider === "mock") await markShopOrderPaid(o.id, o.paymentRef);
  redirect(`/shop/bestellung/${token}`);
}
