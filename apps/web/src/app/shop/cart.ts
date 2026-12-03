import "server-only";
import { cookies } from "next/headers";
import { type CartLine, parseCart, serializeCart } from "@avrupadasat/core/shop";
import { env } from "@/server/env";

const COOKIE = "shop_cart";

export async function readCart(): Promise<CartLine[]> {
  return parseCart((await cookies()).get(COOKIE)?.value);
}

export async function writeCart(lines: CartLine[]) {
  const c = await cookies();
  if (!lines.length) c.delete(COOKIE);
  else
    c.set(COOKIE, serializeCart(lines), {
      httpOnly: true,
      secure: env.isProd,
      sameSite: "lax",
      path: "/shop",
      maxAge: 30 * 24 * 3600,
    });
}
