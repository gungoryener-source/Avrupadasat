import Link from "next/link";
import { euroDe } from "@avrupadasat/core/shop";
import { shopShipping } from "@avrupadasat/core/pricing";
import { priceCart } from "@/server/shop";
import { updateCartAction } from "../actions";
import { readCart } from "../cart";

export const metadata = { title: "Warenkorb", robots: { index: false, follow: false } };

export default async function Cart() {
  const { lines, totals, problems } = await priceCart(await readCart());
  if (!lines.length)
    return (
      <>
        <h1>Warenkorb</h1>
        <p>Ihr Warenkorb ist leer.</p>
        <Link href="/shop">Weiter einkaufen</Link>
      </>
    );
  return (
    <>
      <h1>Warenkorb</h1>
      {problems.length > 0 && <p className="shop-alert">{problems.join(" ")}</p>}
      <table>
        <thead>
          <tr>
            <th>Artikel</th>
            <th>Menge</th>
            <th className="num">Preis</th>
            <th className="num">Summe</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.variantId}>
              <td>
                <Link href={`/shop/p/${l.slug}`}>{l.title}</Link>
              </td>
              <td>
                <form action={updateCartAction} style={{ display: "flex", gap: 6 }}>
                  <input type="hidden" name="variantId" value={l.variantId} />
                  <input
                    name="quantity"
                    type="number"
                    min={0}
                    max={10}
                    defaultValue={l.quantity}
                    aria-label={`Menge ${l.title}`}
                    style={{ width: 60 }}
                  />
                  <button className="shop-btn2" type="submit">
                    Ändern
                  </button>
                </form>
              </td>
              <td className="num">{euroDe(l.unitCents)}</td>
              <td className="num">{euroDe(l.unitCents * l.quantity)}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={3}>Zwischensumme</td>
            <td className="num">{euroDe(totals.subtotalCents)}</td>
          </tr>
          <tr>
            <td colSpan={3}>
              Versand (Deutschland)
              {totals.shippingCents > 0 && (
                <span className="shop-muted">
                  {" "}
                  · versandkostenfrei ab {euroDe(shopShipping.freeFromCents)}
                </span>
              )}
            </td>
            <td className="num">
              {totals.shippingCents ? euroDe(totals.shippingCents) : "kostenlos"}
            </td>
          </tr>
          <tr>
            <td colSpan={3}>
              <b>Gesamtsumme</b>{" "}
              <span className="shop-muted">inkl. {euroDe(totals.vatCents)} MwSt.</span>
            </td>
            <td className="num">
              <b>{euroDe(totals.totalCents)}</b>
            </td>
          </tr>
        </tbody>
      </table>
      <p style={{ marginTop: 16 }}>
        {problems.length === 0 && (
          <Link className="shop-btn" href="/shop/kasse" style={{ textDecoration: "none" }}>
            Zur Kasse
          </Link>
        )}{" "}
        <Link href="/shop">Weiter einkaufen</Link>
      </p>
    </>
  );
}
