import Link from "next/link";
import { redirect } from "next/navigation";
import { euroDe } from "@avrupadasat/core/shop";
import { priceCart } from "@/server/shop";
import { readCart } from "../cart";
import { CheckoutForm } from "./form";

export const metadata = { title: "Kasse", robots: { index: false, follow: false } };

export default async function Checkout() {
  const { lines, totals, problems } = await priceCart(await readCart());
  if (!lines.length || problems.length) redirect("/shop/warenkorb");
  return (
    <>
      <h1>Kasse</h1>
      <div className="shop-pdp">
        <CheckoutForm totalLabel={euroDe(totals.totalCents)} />
        <section>
          <h2>Ihre Bestellung</h2>
          <table>
            <tbody>
              {lines.map((l) => (
                <tr key={l.variantId}>
                  <td>
                    {l.quantity} × {l.title}
                  </td>
                  <td className="num">{euroDe(l.unitCents * l.quantity)}</td>
                </tr>
              ))}
              <tr>
                <td>Versand</td>
                <td className="num">
                  {totals.shippingCents ? euroDe(totals.shippingCents) : "kostenlos"}
                </td>
              </tr>
              <tr>
                <td>
                  <b>Gesamtsumme</b>
                  <br />
                  <span className="shop-muted">
                    enthaltene MwSt. (19 %): {euroDe(totals.vatCents)}
                  </span>
                </td>
                <td className="num">
                  <b>{euroDe(totals.totalCents)}</b>
                </td>
              </tr>
            </tbody>
          </table>
          <p>
            <Link href="/shop/warenkorb">Warenkorb bearbeiten</Link>
          </p>
        </section>
      </div>
    </>
  );
}
