import type { Metadata } from "next";
import { formatEur } from "@avrupadasat/core/pricing";
import { Logo } from "@avrupadasat/ui";
import { fmtDate } from "@/components/AppShell";
import { nowMs } from "@/server/clock";
import { supplierPortal } from "@/server/dropship";
import { ShipForm } from "./ShipForm";

export const metadata: Metadata = {
  title: "Tedarikçi portalı",
  robots: { index: false, follow: false },
};

/** Tedarikçi portalı: hesap yok; firmaya özel bağlantı. Alıcı adresi yalnız açık siparişte. */
export default async function SupplierPortal({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = await supplierPortal(token);
  const now = nowMs();
  return (
    <main className="wrap" style={{ maxWidth: 900, padding: "36px 20px" }}>
      <Logo />
      {!p ? (
        <div className="card" style={{ marginTop: 24 }}>
          <h1 style={{ marginTop: 0 }}>Bağlantı geçersiz</h1>
          <p className="muted">
            Bağlantı yenilenmiş veya erişim kapatılmış olabilir. Satıcı firmayla iletişime geçin.
          </p>
        </div>
      ) : (
        <>
          <h1>Tedarikçi portalı · {p.supplier.name}</h1>
          <p className="muted">
            Satıcı: {p.seller}. Aşağıdaki siparişleri alıcıya doğrudan gönderin ve takip numarasını
            girin; numara satış kanalına otomatik iletilir.
          </p>
          {p.orders.length === 0 && <p className="card">Açık sipariş yok.</p>}
          {p.orders.map((o) => (
            <section key={o.id} className="card" style={{ marginTop: 16 }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>Sipariş {o.reference}</h2>
                <span
                  className={`tag ${o.status === "OPEN" ? (o.dueBy.getTime() < now ? "red" : "warn") : "ok"}`}
                >
                  {o.status === "OPEN"
                    ? `Son gönderim ${fmtDate(o.dueBy)}`
                    : `Gönderildi ${o.shippedAt ? fmtDate(o.shippedAt) : ""}`}
                </span>
              </div>
              <table className="tbl" style={{ margin: "12px 0" }}>
                <thead>
                  <tr>
                    <th>Ürün</th>
                    <th>Tedarikçi kodu</th>
                    <th>Adet</th>
                  </tr>
                </thead>
                <tbody>
                  {o.lines.map((l) => (
                    <tr key={l.sku}>
                      <td>
                        {l.name} <span className="muted mono">({l.sku})</span>
                      </td>
                      <td className="mono">{l.supplierSku ?? "—"}</td>
                      <td>{l.quantity}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {o.shipTo && (
                <div className="g2">
                  <address style={{ fontStyle: "normal" }}>
                    <b>{o.shipTo.name}</b>
                    <br />
                    {o.shipTo.street}
                    <br />
                    {o.shipTo.zip} {o.shipTo.city}
                    <br />
                    {o.shipTo.country}
                  </address>
                  <p className="note" style={{ margin: 0, fontSize: 13 }}>
                    Gönderi değeri {formatEur(o.valueCents, { decimals: true })}. {o.customs}
                  </p>
                </div>
              )}
              {o.status === "OPEN" ? (
                <ShipForm token={token} poId={o.id} />
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  {o.carrier} · <span className="mono">{o.trackingNo}</span>
                </p>
              )}
            </section>
          ))}
        </>
      )}
    </main>
  );
}
