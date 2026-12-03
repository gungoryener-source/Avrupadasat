import Link from "next/link";
import { formatEur } from "@avrupadasat/core/pricing";
import { fmtDate } from "@/components/AppShell";
import { vendorOrders } from "@/server/catalog-seller";
import { nowMs } from "@/server/clock";
import { requireVendor } from "@/server/session";
import { VendorShipForm } from "./ship-form";

export const metadata = { title: "Siparişler" };

export default async function VendorOrders({
  searchParams,
}: {
  searchParams: Promise<{ sekme?: string }>;
}) {
  const s = await requireVendor();
  const tab = (await searchParams).sekme === "gonderilen" ? "shipped" : "open";
  const rows = await vendorOrders(s.vendorId, tab);
  const now = nowMs();
  return (
    <>
      <h1>Siparişler</h1>
      <nav className="inline-form" aria-label="Sekmeler">
        <Link
          href="/tedarikci-paneli/siparisler"
          aria-current={tab === "open" ? "page" : undefined}
        >
          Gönderilecek
        </Link>
        <Link
          href="/tedarikci-paneli/siparisler?sekme=gonderilen"
          aria-current={tab === "shipped" ? "page" : undefined}
        >
          Gönderilen (60 gün)
        </Link>
      </nav>
      {rows.length === 0 && (
        <p className="muted">{tab === "open" ? "Gönderilecek sipariş yok." : "Kayıt yok."}</p>
      )}
      {rows.map((o) => (
        <section key={o.id} className="card">
          <h2>
            {o.reference} · {o.seller}{" "}
            {o.status === "OPEN" ? (
              <span className={`tag ${o.dueBy.getTime() < now ? "red" : "warn"}`}>
                Son gönderim: {fmtDate(o.dueBy)}
              </span>
            ) : (
              <span className="tag ok">Gönderildi {fmtDate(o.shippedAt)}</span>
            )}
          </h2>
          <table className="tbl">
            <thead>
              <tr>
                <th>Sizin SKU</th>
                <th>Ürün</th>
                <th>Adet</th>
                <th>Toptan</th>
              </tr>
            </thead>
            <tbody>
              {o.lines.map((l, i) => (
                <tr key={i}>
                  <td className="mono">{l.supplierSku ?? l.sku}</td>
                  <td>{l.name}</td>
                  <td>{l.quantity}</td>
                  <td>{formatEur(l.priceCents, { decimals: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {o.shipTo && (
            <p>
              <b>Teslimat adresi:</b>
              <br />
              {o.shipTo.name}
              <br />
              {o.shipTo.street}
              <br />
              {o.shipTo.zip} {o.shipTo.city}, {o.shipTo.country}
            </p>
          )}
          <p className="muted">{o.customs}</p>
          {o.status === "OPEN" && o.route === "DE" ? (
            <p className="alert-info">
              Almanya deposundan gönderilecek: depo hazırlayıp kargolar, sizin işlem yapmanız
              gerekmez. Stoğunuzdan düşüldü.
            </p>
          ) : o.status === "OPEN" ? (
            <VendorShipForm id={o.id} />
          ) : (
            <p>
              {o.carrier} · <span className="mono">{o.trackingNo}</span>
            </p>
          )}
        </section>
      ))}
    </>
  );
}
