import { notFound } from "next/navigation";
import { euroDe } from "@avrupadasat/core/shop";
import { shopOrderByToken } from "@/server/shop";
import { shopPayments } from "@/server/shop-payments";
import { mockPayAction } from "../../actions";

export const metadata = { title: "Testzahlung", robots: { index: false, follow: false } };

/** Yalnız ödeme anahtarı yokken (mock): gerçek ödeme alınmaz */
export default async function MockPayment({ params }: { params: Promise<{ token: string }> }) {
  if (shopPayments().name !== "mock") notFound();
  const { token } = await params;
  const o = await shopOrderByToken(token);
  if (!o || o.status !== "PENDING_PAYMENT") notFound();
  return (
    <div style={{ maxWidth: 520 }}>
      <h1>Testzahlung</h1>
      <p className="shop-draft">
        Testmodus: Es ist kein Zahlungsdienstleister angebunden. Es wird keine echte Zahlung
        ausgeführt.
      </p>
      <p>
        Bestellung {o.number} · {euroDe(o.data.amounts.totalCents)}
      </p>
      <form action={mockPayAction}>
        <input type="hidden" name="token" value={token} />
        <button className="shop-btn" type="submit">
          Testzahlung abschließen
        </button>
      </form>
    </div>
  );
}
