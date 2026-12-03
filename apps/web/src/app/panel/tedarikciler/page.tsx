import { forTenant } from "@avrupadasat/db";
import { formatEur } from "@avrupadasat/core/pricing";
import { fmtDate } from "@/components/AppShell";
import { Submit } from "@/components/Submit";
import { Card, PageHeader } from "@/components/panel/ui";
import { nowMs } from "@/server/clock";
import { db } from "@/server/db";
import { requireClient } from "@/server/session";
import { toggleSupplierAction } from "./actions";
import { NewSupplierForm, RotateLink } from "./forms";

export const metadata = { title: "Tedarikçiler (dropship)" };

export default async function SuppliersPage() {
  const s = await requireClient("stock.read");
  const t = forTenant(db(), s.actor.tenantId);
  const [suppliers, pos, items] = await Promise.all([
    t.supplier.findMany({ orderBy: { name: "asc" } }),
    t.dropshipOrder.findMany({
      where: { OR: [{ status: "OPEN" }, { trackingPushError: { not: null } }] },
      include: { supplier: { select: { name: true } } },
      orderBy: { dueBy: "asc" },
      take: 100,
    }),
    t.stockItem.groupBy({
      by: ["supplierId"],
      where: { fulfillmentMode: "DROPSHIP" },
      _count: true,
    }),
  ]);
  const orders = new Map(
    (
      await t.order.findMany({
        where: { id: { in: pos.map((p) => p.orderId) } },
        select: { id: true, externalId: true },
      })
    ).map((o) => [o.id, o.externalId]),
  );
  const productCount = new Map(items.map((i) => [i.supplierId, i._count]));
  const now = nowMs();
  return (
    <>
      <PageHeader
        title="Tedarikçiler (dropship)"
        desc="Dropship ürünlerde stok tedarikçidedir: sipariş gelince tedarikçiye otomatik sipariş (PO) açılır ve e-postayla portal bağlantısı gider; tedarikçi alıcıya gönderip takip numarasını girer, numara satış kanalına iletilir."
      />
      <div className="note" style={{ padding: "12px 16px", marginBottom: 16 }}>
        Türkiye&apos;den AB tüketicisine doğrudan paket gönderiminde gümrük ve KDV usulü (IOSS,
        düşük değerli gönderiler), ambalaj ve ürün sorumluluğu ayrıca değerlendirilmelidir. Bu
        konuda danışmanınızla görüşün; tedarikçi portalında her siparişte gümrük notu gösterilir.
      </div>
      <div className="grid grid-2">
        <Card title="Yeni tedarikçi">
          <NewSupplierForm />
        </Card>
        <Card title={`Tedarikçiler (${suppliers.length})`}>
          {suppliers.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Henüz tedarikçi yok. Ekledikten sonra ürün kartında gönderim modunu
              &quot;dropship&quot; yapın.
            </p>
          ) : (
            <table className="tbl">
              <tbody>
                {suppliers.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <b>{x.name}</b>
                      <br />
                      <span className="muted" style={{ fontSize: 12 }}>
                        {x.email} · {x.country} · {x.leadTimeDays} gün ·{" "}
                        {productCount.get(x.id) ?? 0} ürün
                      </span>
                    </td>
                    <td>
                      {x.active ? (
                        <span className="tag ok">Aktif</span>
                      ) : (
                        <span className="tag">Kapalı</span>
                      )}
                    </td>
                    <td>
                      {x.vendorId ? (
                        <span className="muted" style={{ fontSize: 12 }}>
                          Katalog tedarikçisi: siparişler tedarikçi paneline düşer
                        </span>
                      ) : (
                        <RotateLink id={x.id} />
                      )}
                      <form action={toggleSupplierAction}>
                        <input type="hidden" name="id" value={x.id} />
                        <input type="hidden" name="active" value={x.active ? "0" : "1"} />
                        <Submit>{x.active ? "Erişimi kapat" : "Etkinleştir"}</Submit>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <div style={{ marginTop: 16 }}>
        <Card title="Açık tedarikçi siparişleri">
          {pos.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Açık tedarikçi siparişi yok.
            </p>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Sipariş</th>
                  <th>Tedarikçi</th>
                  <th>Değer</th>
                  <th>Son gönderim</th>
                  <th>Durum</th>
                </tr>
              </thead>
              <tbody>
                {pos.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">{orders.get(p.orderId)}</td>
                    <td>{p.supplier.name}</td>
                    <td>{formatEur(p.valueCents, { decimals: true })}</td>
                    <td>
                      {fmtDate(p.dueBy)}
                      {p.status === "OPEN" && p.dueBy.getTime() < now && (
                        <span className="tag red"> Gecikti</span>
                      )}
                    </td>
                    <td>
                      {p.status === "OPEN"
                        ? "Tedarikçide"
                        : `Gönderildi · ${p.carrier} ${p.trackingNo}`}
                      {p.trackingPushError && (
                        <div style={{ color: "var(--err)", fontSize: 12 }}>
                          Kanala bildirilemedi: {p.trackingPushError}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
