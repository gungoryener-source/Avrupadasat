import Link from "next/link";
import { notFound } from "next/navigation";
import { euroDe, SHOP_STATUS_DE } from "@avrupadasat/core/shop";
import { confirmShopPayment, shopOrderByToken } from "@/server/shop";

export const metadata = {
  title: "Ihre Bestellung",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ShopOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { token } = await params;
  // Zahlungsdienstleister-Rückkehr: Zahlung serverseitig prüfen
  await confirmShopPayment(token, (await searchParams).session_id);
  const o = await shopOrderByToken(token);
  if (!o) notFound();
  const d = o.data;
  return (
    <div style={{ maxWidth: 760 }}>
      <p className="shop-muted">Bestellung {o.number}</p>
      <h1>
        {o.status === "PENDING_PAYMENT" ? "Zahlung ausstehend" : "Vielen Dank für Ihre Bestellung"}
      </h1>
      <p className={o.status === "CANCELED" ? "shop-alert" : "shop-ok"}>
        Status: <b>{SHOP_STATUS_DE[o.status]}</b>
        {o.status === "SHIPPED" && o.trackingNo && (
          <>
            {" "}
            · {o.carrier} · Sendungsnummer {o.trackingNo}
          </>
        )}
      </p>
      {o.status === "PAID" && (
        <p>
          Sie erhalten eine Bestellbestätigung per E-Mail an {d.buyer.email} mit der
          Widerrufsbelehrung.
        </p>
      )}
      <table>
        <tbody>
          {d.items.map((i) => (
            <tr key={i.variantId}>
              <td>
                {i.quantity} × {i.title}
              </td>
              <td className="num">{euroDe(i.unitCents * i.quantity)}</td>
            </tr>
          ))}
          <tr>
            <td>Versand</td>
            <td className="num">
              {d.amounts.shippingCents ? euroDe(d.amounts.shippingCents) : "kostenlos"}
            </td>
          </tr>
          <tr>
            <td>
              <b>Gesamtsumme</b>{" "}
              <span className="shop-muted">inkl. {euroDe(d.amounts.vatCents)} MwSt.</span>
            </td>
            <td className="num">
              <b>{euroDe(d.amounts.totalCents)}</b>
            </td>
          </tr>
        </tbody>
      </table>
      <h2>Lieferadresse</h2>
      <p>
        {d.buyer.firstName} {d.buyer.lastName}
        <br />
        {d.buyer.street}
        <br />
        {d.buyer.zip} {d.buyer.city}
      </p>
      {o.status !== "PENDING_PAYMENT" && o.status !== "CANCELED" && (
        <p>
          <a href={`/shop/bestellung/${token}/rechnung`}>Rechnung (PDF)</a> ·{" "}
          <Link href="/retoure">Rücksendung anmelden</Link> ·{" "}
          <Link href="/shop/widerruf">Widerrufsbelehrung</Link>
        </p>
      )}
    </div>
  );
}
