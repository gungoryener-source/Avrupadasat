import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { brand } from "@avrupadasat/core/brand.config";
import { storeEnabled } from "@avrupadasat/core/shop";
import { readCart } from "./cart";
import "./shop.css";

export const metadata: Metadata = {
  title: { default: `${brand.name} Shop`, template: `%s | ${brand.name} Shop` },
};

/** Mağaza STORE_ENABLED kapalıyken (varsayılan; demoda açık) tamamen 404'tür */
export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  if (!storeEnabled()) notFound();
  const count = (await readCart()).reduce((a, c) => a + c.quantity, 0);
  return (
    <div className="shop" lang="de">
      <header className="shop-top">
        <Link href="/shop" className="shop-brand">
          {brand.name} <span>Shop</span>
        </Link>
        <nav>
          <Link href="/shop">Alle Produkte</Link>
          <Link href="/shop/warenkorb" className="shop-cart">
            Warenkorb{count > 0 ? ` (${count})` : ""}
          </Link>
        </nav>
      </header>
      <main className="shop-main">{children}</main>
      <footer className="shop-foot">
        <nav>
          <Link href="/impressum">Impressum</Link>
          <Link href="/shop/agb">AGB</Link>
          <Link href="/shop/widerruf">Widerrufsbelehrung</Link>
          <Link href="/shop/datenschutz">Datenschutz</Link>
          <Link href="/shop/versand">Versand und Zahlung</Link>
          <Link href="/retoure">Rücksendung</Link>
        </nav>
        <p>Alle Preise inkl. gesetzlicher MwSt., zzgl. Versandkosten.</p>
      </footer>
    </div>
  );
}
