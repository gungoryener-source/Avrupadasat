import { stageName } from "@avrupadasat/core/shipment-stages";
import { fmtDate } from "@/components/AppShell";
import { Submit } from "@/components/Submit";
import { db } from "@/server/db";
import { requireVendor } from "@/server/session";
import { vendorWarehouseOverview } from "@/server/vendor-warehouse";
import { openWarehouseAction } from "./actions";
import { VendorAsnForm } from "./asn-form";

export const metadata = { title: "Almanya deposu" };

export default async function VendorWarehouse() {
  const s = await requireVendor();
  const [wh, deSkus] = await Promise.all([
    vendorWarehouseOverview(s.vendorId),
    db().catalogVariant.findMany({
      where: { product: { vendorId: s.vendorId, shipFromDe: true, status: { not: "ARCHIVED" } } },
      select: { vendorSku: true },
      orderBy: { vendorSku: "asc" },
    }),
  ]);
  return (
    <>
      <h1>Almanya deposu</h1>
      <p className="muted">
        Ürünlerinizi Almanya deposuna gönderirseniz siparişler 1–3 iş gününde alıcıya ulaşır ve
        satıcılar daha çok tercih eder. Stok sizin adınıza tutulur; depoya ulaşan miktar kataloğa
        otomatik yansır. Almanya deposundan gidecek siparişleri depo hazırlar, sizin işlem yapmanız
        gerekmez. TODO(verify): depo hizmet ücretleri ve ithalatçı/AB sorumlu kişi modeli sözleşmede
        netleşecek.
      </p>
      {deSkus.length === 0 && (
        <p className="alert-info">
          Henüz &quot;Almanya deposunda stok tutuyorum&quot; işaretli ürününüz yok. Ürün sayfasından
          gönderim yerini açın.
        </p>
      )}
      {!wh ? (
        deSkus.length > 0 && (
          <form action={openWarehouseAction} className="card">
            <p>
              Depo hesabınız açıldığında ekibimiz ithalat ve AB sorumlu kişi bilgilerini sizinle
              tamamlar; ardından sevkiyat bildirebilirsiniz.
            </p>
            <Submit>Almanya deposu hesabını aç</Submit>
          </form>
        )
      ) : (
        <>
          <section className="card">
            <h2>Depodaki stok</h2>
            <table className="tbl">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Ürün</th>
                  <th>Depoda</th>
                  <th>Siparişe ayrılan</th>
                  <th>Satılabilir</th>
                </tr>
              </thead>
              <tbody>
                {wh.items.map((i) => (
                  <tr key={i.sku}>
                    <td className="mono">{i.sku}</td>
                    <td>{i.name}</td>
                    <td>{i.quantity}</td>
                    <td>{i.reserved}</td>
                    <td>
                      <b>{Math.max(0, i.quantity - i.reserved)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="card">
            <h2>Depoya sevkiyat bildir</h2>
            <VendorAsnForm skus={deSkus.map((d) => d.vendorSku)} />
          </section>
          <section className="card">
            <h2>Sevkiyatlar</h2>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Referans</th>
                  <th>Durum</th>
                  <th>Ürün çeşidi</th>
                  <th>Tahmini varış</th>
                  <th>Bildirim</th>
                </tr>
              </thead>
              <tbody>
                {wh.shipments.map((x) => (
                  <tr key={x.id}>
                    <td>{x.reference}</td>
                    <td>
                      <span className="tag">{stageName(x.stage)}</span>
                    </td>
                    <td>{x._count.lines}</td>
                    <td>{fmtDate(x.expectedAt)}</td>
                    <td>{fmtDate(x.createdAt)}</td>
                  </tr>
                ))}
                {wh.shipments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      Sevkiyat yok.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
